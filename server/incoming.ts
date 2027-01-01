import { createHash, randomUUID } from 'node:crypto'
import { closeSync, constants, fstatSync, fsyncSync, linkSync, lstatSync, openSync, readlinkSync, renameSync, unlinkSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { z } from 'zod'
import { checkPath, checkPermanent } from './files.ts'
import { inputRevision, openInput, openParent } from './input-file.ts'
import type { Row } from '../shared/model.ts'
import type { Store } from './store.ts'
import type { Workspace } from './workspace.ts'

const path = z.string().min(1).max(4096)
const revision = z.string().regex(/^[a-f0-9]{64}$/)
const input = z.strictObject({path:path.startsWith('Incoming/'),rev:revision})
const dependencies = z.array(input).min(1)
type Input = z.infer<typeof input>
export const cleanupArgs = z.strictObject({
  items:z.array(input).min(1).max(100).describe('Exact processed revisions, up to 100 per call. Never include a folder.'),
  results:z.array(path).describe('Every shared result such as the saved gallery note. Space also verifies associated saves. Use [] only for independent inputs.')
})
const outcome = z.strictObject({path,status:z.enum(['removed','changed','unprocessed','unsaved','uncertain'])})
const receipt = z.strictObject({op:z.string(),hash:revision,items:z.array(outcome)})
const schema = z.strictObject({
  processed:z.array(input),
  saves:z.array(z.strictObject({inputs:dependencies,to:path,effect:revision,previous:z.string().optional(),change:z.string().optional()})),
  cleanups:z.array(receipt),
  claim:z.strictObject({op:z.string(),path:input.shape.path,token:z.uuid()}).optional()
})
type Progress = z.infer<typeof schema>
type Receipt = z.infer<typeof receipt>

// Neither the processed inputs nor cleanup receipts belong to the Git job.
function load(store:Store,id:string):Progress {
  const data = store.localIncoming(id)
  return data ? schema.parse(JSON.parse(data.toString())) : {processed:[],saves:[],cleanups:[]}
}

function save(store:Store,id:string,state:Progress) {
  store.localIncoming(id,Buffer.from(JSON.stringify(state)))
}

export function processedInputs(store:Store,id:string) {
  return load(store,id).processed
}

export function usedCleanupOp(store:Store,id:string,op:string) {
  return load(store,id).cleanups.some(entry => entry.op === op)
}

// A crash can leave Git ahead of the local receipt. Only a new change
// matching the pending fingerprint can complete that particular intent.
function reconcile(state:Progress,rows:Row[]) {
  let changed = false
  for (const intent of state.saves) {
    if (intent.change) continue
    const row = rows.find(row => row.incoming && row.effect === intent.effect && row.paths[0] === intent.to)
    if (row && row.id !== intent.previous) {
      intent.change = row.id
      changed = true
    }
  }
  return changed
}

// Save and cleanup are mutually exclusive per assignment. A fresh rebuild
// supersedes a pending intent only for the same destination and input set.
export function trackSave(workspace:Workspace,id:string,inputs:Input[],to:string,effect:string,
  publish:()=>Row|Promise<Row>) {
  const {store,history} = workspace
  const state = load(store,id)
  const rows = history.rows().filter(row => row.assignment === id)
  reconcile(state,rows)
  inputs = dependencies.parse(inputs).sort((a,b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
  const previous = rows.find(row => row.incoming && row.effect === effect)?.id
  state.saves = state.saves.filter(item => item.change || item.to !== to || JSON.stringify(item.inputs) !== JSON.stringify(inputs))
  state.saves.push({inputs,to,effect,previous})
  save(store,id,state)
  function complete(change:Row) {
    // Processing another input can finish while the output streams.
    const current = load(store,id)
    const intent = current.saves.find(item => !item.change && item.effect === effect)
    if (!intent) throw Error('Incoming save record unavailable.')
    intent.change = change.id
    save(store,id,current)
    return change
  }
  const result = publish()
  return result instanceof Promise ? result.then(complete) : complete(result)
}

export function markInput(store:Store,id:string,record:Input) {
  input.parse(record)
  const {fd,stat} = openInput(store.root,record.path)
  closeSync(fd)
  if (inputRevision(stat) !== record.rev) throw Error('Input changed. Check this file again.')
  const state = load(store,id)
  state.processed = state.processed.filter(item => item.path !== record.path)
  state.processed.push(record)
  save(store,id,state)
  return record
}

function verifiedOutputs(workspace:Workspace,id:string,state:Progress,results:string[]) {
  const {store,history} = workspace
  const rows = history.rows().filter(row => row.assignment === id)
  reconcile(state,rows)
  const sources = new Map(state.saves.map(intent => [intent.change,intent]))
  const failed = new Set<string>()
  const processed = new Map(state.processed.map(item => [item.path,item.rev]))
  const draft = (path:string) => workspace.hasUnsavedDraft(path) || store.draftWrites().some(item => item.path === path)
  const checks:{revs?:Set<string>,valid:()=>boolean}[] = []
  function verify(path:string,commit:string,revs?:Set<string>) {
    try {
      const current = store.verifiedOutput(path,commit)
      if (!current || draft(path)) return false
      checks.push({revs,valid:() => !draft(path) && current()})
      return true
    } catch { return false }
  }
  // An assignment may have arrived in a clone without its local evidence.
  // Git alone cannot identify which scans an output used.
  for (const row of rows) {
    if (!row.incoming) continue
    const intent = sources.get(row.id)
    if (intent?.effect !== row.effect || intent?.to !== row.paths[0])
      throw Error('Expected all selected results to have local input records before cleanup.')
  }
  const destinations = new Set<string>()
  for (const intent of state.saves) {
    if (!intent.change || !rows.some(row => row.incoming && row.id === intent.change)) {
      // A replacement with its own processed revision is a different input.
      // Keep the unresolved intent, but do not attribute it to the new arrival.
      for (const item of intent.inputs) {
        if (!processed.has(item.path) || processed.get(item.path) === item.rev) failed.add(item.rev)
      }
    } else destinations.add(intent.to)
  }
  // Only the most recent applied whole-file save can cover inputs. Earlier
  // inputs absent from that result stay in Incoming even when bytes match.
  for (const path of destinations) {
    const row = rows.find(row => row.state === 'Applied' && (row.action === 'create' || row.action === 'replace') && row.paths[0] === path)
    const covered = new Set(row && sources.get(row.id)?.inputs.map(item => item.rev))
    if (!row || !covered.size || !verify(path,row.commit,covered)) covered.clear()
    for (const intent of state.saves) {
      if (intent.change && intent.to === path)
        for (const item of intent.inputs) if (!covered.has(item.rev)) failed.add(item.rev)
    }
  }
  let shared = false
  for (const path of results) {
    checkPermanent(path)
    const row = rows.find(row => row.state === 'Applied' && row.paths.includes(path))
    if (!row || !verify(path,row.commit))
      throw Error('Expected a saved, unchanged assignment result before cleanup.')
    // A gallery note can refer to any selection in this assignment.
    if (!row.incoming) shared = true
  }
  if (shared && failed.size) throw Error('Expected all selected results to be saved and unchanged before cleanup.')
  return (rev:string) => {
    if (failed.has(rev)) return false
    try { return checks.every(check => !shared && check.revs && !check.revs.has(rev) || check.valid()) }
    catch { return false }
  }
}

function pendingDirectory(root:string) {
  const parent = openParent(root,'.space/record')
  try {
    return openSync('/proc/self/fd/'+parent+'/pending',constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW)
  } finally { closeSync(parent) }
}

function heldPath(directory:number,token:string) {
  return '/proc/self/fd/'+directory+'/cleanup-'+token
}

// A crash or replacement race must never cause us to unlink an unverified
// file. Return the claimed entry only into an empty slot. On conflict leave
// both files for the owner, with the local journal identifying the slot.
function recoverClaim(store:Store,id:string,state:Progress) {
  const claim = state.claim
  if (!claim) return
  const directory = pendingDirectory(store.root)
  try {
    const held = heldPath(directory,claim.token)
    const entry = lstatSync(held,{throwIfNoEntry:false})
    if (entry) {
      const parent = openParent(store.root,claim.path)
      try {
        linkSync(held,'/proc/self/fd/'+parent+'/'+basename(claim.path))
        fsyncSync(parent)
        unlinkSync(held)
        fsyncSync(directory)
      } finally { closeSync(parent) }
    }
    const previous = state.cleanups.find(item => item.op === claim.op)
    if (!previous) throw Error()
    previous.items.push({path:claim.path,status:entry ? 'changed' : 'uncertain'})
    delete state.claim
    save(store,id,state)
  } catch {
    throw Error('Incoming cleanup interrupted. Check .space/pending/cleanup-'+claim.token+' before retrying.')
  } finally { closeSync(directory) }
}

export function resumeIncoming({store,history}:Workspace,id:string) {
  const state = load(store,id)
  recoverClaim(store,id,state)
  if (state.saves.some(item => !item.change) && reconcile(state,history.rows().filter(row => row.assignment === id)))
    save(store,id,state)
  const pending = new Set(state.saves.filter(item => !item.change).map(item => item.to))
  if (state.processed.length || state.cleanups.length || state.saves.length)
    return {processed:state.processed.length,pending:[...pending],cleanups:state.cleanups.map(({op,items}) => ({
      op,removed:items.filter(i => i.status==='removed').length,skipped:items.filter(i => i.status!=='removed').length
    }))}
}

export function finishIncoming(store:Store,id:string) {
  if (!store.localIncoming(id)) return
  const state = load(store,id)
  recoverClaim(store,id,state)
  store.localIncoming(id,null)
}

function remove(store:Store,id:string,state:Progress,op:string,{path,rev}:Input,verified:(rev:string)=>boolean) {
  const parent = openParent(store.root,path)
  try {
    const {fd,stat} = openInput(store.root,path)
    try {
      if (inputRevision(stat) !== rev) return 'changed' as const
      const directory = pendingDirectory(store.root)
      try {
        const token = randomUUID()
        const source = '/proc/self/fd/'+parent+'/'+basename(path)
        const held = heldPath(directory,token)
        state.claim = {op,path,token}
        save(store,id,state)
        store.checkIncoming()
        if (!verified(rev)) {
          delete state.claim
          return 'unsaved' as const
        }
        const stillInside = () => readlinkSync('/proc/self/fd/'+parent) === dirname(join(store.root,path))
        if (!stillInside() || inputRevision(lstatSync(source,{bigint:true})) !== rev) {
          delete state.claim
          return 'changed' as const
        }
        // Claim by rename before unlinking. A new arrival at the old name
        // is never the target of an unlink, even if its contents match.
        renameSync(source,held)
        fsyncSync(parent)
        fsyncSync(directory)
        const current = lstatSync(held,{bigint:true})
        if (!stillInside() || current.ino !== stat.ino || current.dev !== stat.dev || current.nlink !== 1n ||
            current.size !== stat.size || current.mtimeNs !== stat.mtimeNs ||
            inputRevision(fstatSync(fd,{bigint:true})) !== inputRevision(current)) throw Error()
        unlinkSync(held)
        fsyncSync(directory)
        delete state.claim
        return 'removed' as const
      } finally { closeSync(directory) }
    } finally { closeSync(fd) }
  } finally { closeSync(parent) }
}

// Each item has a durable result. Stop and a new attempt can interleave only
// between items. Revalidate the caller then reload progress after each yield.
export async function cleanupInputs(workspace:Workspace,id:string,op:string,args:z.infer<typeof cleanupArgs>,ready:()=>void) {
  const {store} = workspace
  const hash = createHash('sha256').update(JSON.stringify(args)).digest('hex')
  const paths = new Set<string>()
  for (const {path} of args.items) {
    checkPath(path)
    if (paths.has(path)) throw Error('Expected distinct Incoming paths.')
    paths.add(path)
  }
  let state = load(store,id)
  recoverClaim(store,id,state)
  let result:Receipt = state.cleanups.find(item => item.op === op) ?? {op,hash,items:[]}
  if (result.hash !== hash) throw Error('Operation ID reused with different arguments')
  if (result.items.length === args.items.length) return result.items
  store.checkIncoming()
  let verified = verifiedOutputs(workspace,id,state,args.results)
  if (!state.cleanups.includes(result)) {
    state.cleanups.push(result)
    save(store,id,state)
  }
  for (const item of args.items.slice(result.items.length)) {
    ready()
    let status:z.infer<typeof outcome>['status'] = 'unprocessed'
    if (state.processed.some(p => p.path === item.path && p.rev === item.rev)) {
      try { status = remove(store,id,state,op,item,verified) }
      catch {
        if (state.claim) {
          recoverClaim(store,id,state)
          continue
        }
        status = 'changed'
      }
    }
    result.items.push({path:item.path,status})
    save(store,id,state)
    if (result.items.length % 10 === 0 && result.items.length < args.items.length) {
      workspace.notify()
      await setImmediate()
      ready()
      state = load(store,id)
      result = state.cleanups.find(item => item.op === op)!
      store.checkIncoming()
      verified = verifiedOutputs(workspace,id,state,args.results)
    }
  }
  workspace.notify()
  return result.items
}
