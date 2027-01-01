import { createHash, randomUUID } from 'node:crypto'
import { closeSync, createReadStream, createWriteStream, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { FileCreateArgs, FileRef, FileReplaceArgs } from '../shared/api.ts'
import { incoming } from '../shared/incoming.ts'
import type { Change, Row } from '../shared/model.ts'
import { ordinaryViewFile } from '../shared/view-files.ts'
import { checkName, checkPath } from './files.ts'
import { trackSave } from './incoming.ts'
import { inputRevision, openInput, pinVersion, recheckInput, scanFile, scratchDirectory } from './input-file.ts'
import { rev } from './store.ts'
import type { Actor, Workspace } from './workspace.ts'

type Save = FileCreateArgs | FileReplaceArgs
type Source = {fd:number,rev?:string,verify:()=>void}
const changed = 'Input changed. Check this file again.'

function validateNote(data:Buffer|Source,size:number) {
  const decoder = new TextDecoder('utf-8',{fatal:true})
  const check = (part:Buffer) => {
    if (part.includes(0)) throw Error()
    decoder.decode(part,{stream:true})
  }
  try {
    if (Buffer.isBuffer(data)) check(data)
    else scanFile(data.fd,size,check)
    decoder.decode()
  } catch { throw Error('Expected UTF-8 Markdown without NUL characters.') }
}

// A command may continue writing scratch during a save. Only verified bytes
// from a private file outside both mounts can enter the Git object database.
async function saveScratch(actor:Actor,from:FileRef,commit:(source:Source,size:number)=>Row) {
  const root = scratchDirectory(actor)
  const path = from.path.slice('/scratch/'.length)
  const dir = dirname(root), name = randomUUID()
  const file = join(dir,name)
  try {
    const {fd,stat} = openInput(root,path)
    const size = Number(stat.size)
    const digest = createHash('sha256')
    const source = createReadStream('',{fd,end:Math.max(0,size-1)})
    source.on('data',chunk=>digest.update(chunk))
    await pipeline(source,createWriteStream(file,{flags:'wx',mode:0o600}),{signal:actor.signal})
    actor.ready?.()
    if (source.bytesRead !== size || digest.digest('hex') !== from.rev) throw Error(changed)
    const verify = () => recheckInput(root,path,stat)
    verify()
    const copy = openInput(dir,name)
    try { return commit({fd:copy.fd,rev:from.rev,verify},size) }
    finally { closeSync(copy.fd) }
  } finally { rmSync(file,{force:true}) }
}

function allowSource(actor:Actor,path:string) {
  if (path.startsWith('/scratch/')) {
    scratchDirectory(actor)
    return
  }
  checkPath(path)
  if (/^[a-z][a-z0-9+.-]*:/i.test(path) || (!actor.assignment || actor.invocation) && !ordinaryViewFile(path))
    throw Error('Expected an ordinary workspace source.')
}

// All callers reach the same destination checks, including dependency checks
// after a script has yielded. Store owns the synchronous publication boundary.
export function writeFile(workspace:Workspace,actor:Actor,args:Save,change:Change,prior:()=>Row|undefined) {
  const {store} = workspace
  const {path,from,inputs=[]} = args
  const base = 'rev' in args ? args.rev : 'absent'
  if (!ordinaryViewFile(path)) throw Error('Expected an ordinary workspace destination.')
  const source = 'path' in from ? from : undefined
  if (source) allowSource(actor,source.path)
  const sources = [...inputs]
  if (source && incoming(source.path)) sources.push(source)
  for (const input of inputs) allowSource(actor,input.path)
  const temporary = sources.filter(item=>incoming(item.path))
  const save = () => {
    if (temporary.length) {
      change.incoming = true
      store.checkIncoming()
    }
    const checks: Array<()=>void> = []
    for (const input of inputs) {
      if (input.path === path) {
        if (input.rev !== base) throw Error(changed)
      } else {
        const verify = pinVersion(store,input,actor)
        checks.push(verify)
      }
    }
    function commit(data:Source|Buffer,size:number) {
      actor.ready?.()
      const done = prior()
      if (done) return done
      if (base === 'absent') checkName(store.tree(),path)
      else if (store.revision(path) !== base) throw Error('Stale revision for ' + path)
      if (workspace.hasUnsavedDraft(path)) throw Error('Resolve the open draft before replacing this file.')
      if (/\.md$/i.test(path)) validateNote(data,size)
      if (Buffer.isBuffer(data)) {
        change.savedRev = rev(data)
        store.commit(change,[{path,base,data}])
      } else {
        const verify = () => {
          actor.ready?.()
          if (temporary.length) store.checkIncoming()
          data.verify()
          for (const check of checks) check()
        }
        verify()
        store.commit(change,[{path,base,data:{...data,verify}}])
      }
      const result = workspace.history.findOp(change.op)
      if (result?.id !== change.id) throw Error('Change unavailable. Check recovery status.')
      return result
    }
    if (!('path' in from)) {
      const bytes = 'text' in from ? Buffer.from(from.text) : Buffer.from(from.base64,'base64')
      return commit(bytes,bytes.length)
    }
    if (from.path.startsWith('/scratch/')) return saveScratch(actor,from,commit)
    if (from.path === path) throw Error('Expected a distinct source and destination.')
    const {fd,stat} = openInput(store.root,from.path)
    try {
      const local = incoming(from.path)
      if (local && inputRevision(stat) !== from.rev) throw Error(changed)
      return commit({fd,rev:local ? undefined : from.rev,
        verify:()=>recheckInput(store.root,from.path,stat)},Number(stat.size))
    } finally { closeSync(fd) }
  }
  return temporary.length
    ? trackSave(workspace,actor.assignment!,temporary,path,change.effect!,save)
    : save()
}
