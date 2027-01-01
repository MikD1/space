import { createHash, randomUUID } from 'node:crypto'
import { closeSync, constants, fstatSync, fsyncSync, linkSync, lstatSync, openSync, readlinkSync, renameSync, unlinkSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { z } from 'zod'
import { checkPath, checkPermanent } from './files.ts'
import { inputRevision, openInput, openParent } from './input-file.ts'
import type { Store } from './store.ts'
import type { Workspace } from './workspace.ts'

const path = z.string().min(1).max(4096)
const revision = z.string().regex(/^[a-f0-9]{64}$/)
const input = z.strictObject({path:path.startsWith('Incoming/'),rev:revision})
type Input = z.infer<typeof input>
export const copyArgs = z.strictObject({path:input.shape.path,base:revision,to:path})
export const cleanupArgs = z.strictObject({
  items:z.array(input).min(1).max(100).describe('Exact processed revisions, up to 100 per call. Never include a folder.'),
  results:z.array(path).describe('Every shared result such as the saved gallery note. Space also verifies the copies. Use [] only for independent inputs.')
})
const outcome = z.strictObject({path,status:z.enum(['removed','changed','unprocessed','unsaved','uncertain'])})
const receipt = z.strictObject({op:z.string(),hash:revision,items:z.array(outcome)})
const schema = z.strictObject({
  processed:z.array(input),
  copies:z.array(input.extend({to:path,change:z.string().optional()})),
  cleanups:z.array(receipt),
  claim:z.strictObject({op:z.string(),path:input.shape.path,token:z.uuid()}).optional()
})
type Progress = z.infer<typeof schema>
type Receipt = z.infer<typeof receipt>

// Neither the processed inputs nor cleanup receipts belong to the Git job.
function load(store:Store,id:string):Progress {
  const data = store.localIncoming(id)
  return data ? schema.parse(JSON.parse(data.toString())) : {processed:[],copies:[],cleanups:[]}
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

export function copyEffect(id:string,path:string,base:string,to:string) {
  return createHash('sha256').update(JSON.stringify(['copyIncoming',id,path,base,to])).digest('hex')
}

// Git can publish a copy just before the local receipt is written. Reconcile
// the intent with the committed operation without reissuing a write.
function reconcileCopies(workspace:Workspace,id:string,state:Progress) {
  if (!state.copies.some(copy => !copy.change)) return
  const rows = workspace.history.rows().filter(row => row.assignment === id && row.action === 'copyIncoming')
  for (const copy of state.copies) {
    if (copy.change) continue
    const effect = copyEffect(id,copy.path,copy.rev,copy.to)
    copy.change = rows.find(row => row.effect === effect)?.id
  }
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

export function copyInput(workspace:Workspace,id:string,attempt:string,window:string,op:string,args:z.infer<typeof copyArgs>) {
  checkPath(args.path)
  checkPermanent(args.to)
  const state = load(workspace.store,id)
  reconcileCopies(workspace,id,state)
  // Retain a failed or interrupted copy request as a cleanup blocker until
  // a successful retry for that source, even if the original reply was lost.
  let record = state.copies.find(item => item.path === args.path && item.rev === args.base && item.to === args.to)
  const pending = state.copies.filter(item => !item.change && item.path === args.path)
  const retry = !record && (pending.find(item => item.to === args.to) ?? pending.find(item => item.rev === args.base))
  if (!record) {
    record = {path:args.path,rev:args.base,to:args.to}
    state.copies.push(record)
    save(workspace.store,id,state)
  }
  const result = workspace.copyIncoming(op,{window,assignment:id,attempt},args)
  record.change = result.change.id
  // Only a new save can resolve a failed selection. A replay of another
  // destination leaves outstanding copies blocked.
  if (retry) state.copies.splice(state.copies.indexOf(retry),1)
  save(workspace.store,id,state)
  return result
}

function verifiedOutputs(workspace:Workspace,id:string,state:Progress,results:string[]) {
  const {store,history} = workspace
  reconcileCopies(workspace,id,state)
  const rows = history.rows().filter(row => row.assignment === id)
  const copies = rows.filter(row => row.action === 'copyIncoming')
  const sources = new Map(state.copies.map(copy => [copy.change,copy]))
  const failed = new Set<string>()
  const checks:{rev?:string,valid:()=>boolean}[] = []
  function verify(path:string,commit:string,rev?:string) {
    const current = store.verifiedOutput(path,commit)
    if (!current || workspace.hasUnsavedDraft(path)) return false
    checks.push({rev,valid:() => !workspace.hasUnsavedDraft(path) && current()})
    return true
  }
  for (const copy of state.copies) {
    if (!copy.change || !copies.some(row => row.id === copy.change && row.paths[0] === copy.to))
      failed.add(copy.rev)
  }
  // An unfinished assignment can travel in a clone without the local
  // receipts. Every shared selection must still be present and applied.
  for (const row of copies) {
    const source = sources.get(row.id)
    if (!results.length && !source) continue
    if (row.state !== 'Applied' || !verify(row.paths[0],row.commit,source?.rev)) {
      if (!source) throw Error('Expected all selected copies to be saved and unchanged before cleanup.')
      failed.add(source.rev)
    }
  }
  if (results.length && failed.size) throw Error('Expected all selected copies to be saved and unchanged before cleanup.')
  for (const path of results) {
    checkPermanent(path)
    const row = rows.find(row => row.state === 'Applied' && row.paths.includes(path))
    if (!row || !verify(path,row.commit))
      throw Error('Expected a saved, unchanged assignment result before cleanup.')
  }
  return (rev:string) => {
    if (failed.has(rev)) return false
    try { return checks.every(check => !results.length && check.rev !== rev || check.valid()) }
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

export function resumeIncoming(store:Store,id:string) {
  const state = load(store,id)
  recoverClaim(store,id,state)
  if (state.processed.length || state.cleanups.length || state.copies.length)
    return {processed:state.processed.length,cleanups:state.cleanups.map(({op,items}) => ({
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
