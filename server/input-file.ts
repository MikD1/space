import { createHash } from 'node:crypto'
import {
  closeSync, constants, fstatSync, lstatSync, openSync, readlinkSync, readSync, type BigIntStats
} from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { isUtf8 } from 'node:buffer'
import type { FileReadArgs, FileRef, FileStat, ReadBytesResult, ReadTextResult } from '../shared/api.ts'
import { requireViewFile } from '../shared/view-files.ts'
import { incoming } from '../shared/incoming.ts'
import { checkPath } from './files.ts'
import type { Store } from './store.ts'

// Unlike a content digest this also distinguishes a replacement containing
// the same bytes. Enumerating temporary inputs requires no content reads.
export function inputRevision(stat:BigIntStats) {
  return createHash('sha256').update([stat.dev,stat.ino,stat.ctimeNs,stat.mtimeNs,stat.size].join('/')).digest('hex')
}

const flags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
const unavailable = 'File unavailable. Check the path, permissions and file type. Links are unavailable.'
const changed = 'Input changed. Check this file again.'

// Resolve each component relative to a pinned directory. Never follow a
// script-controlled link on the host. Callers own the returned descriptor.
export function openParent(root:string,path:string) {
  let fd:number|undefined
  try {
    checkPath(path)
    if (/^\.space\//i.test(path) && !path.startsWith('.space/')) throw Error()
    fd = openSync(root,flags | constants.O_DIRECTORY)
    for (const name of path.split('/').slice(0,-1)) {
      const parent = fd
      fd = openSync('/proc/self/fd/'+parent+'/'+name,flags | constants.O_DIRECTORY)
      closeSync(parent)
    }
    if (readlinkSync('/proc/self/fd/'+fd) !== dirname(join(root,path))) throw Error()
    return fd
  } catch {
    if (fd !== undefined) closeSync(fd)
    throw Error(unavailable)
  }
}

export function openInput(root:string,path:string) {
  const parent = openParent(root,path)
  let fd:number|undefined
  try {
    const file = '/proc/self/fd/'+parent+'/'+basename(path)
    const entry = lstatSync(file,{bigint:true})
    if (!entry.isFile() || entry.nlink !== 1n) throw Error()
    fd = openSync(file,flags)
    const stat = fstatSync(fd,{bigint:true})
    if (!stat.isFile() || stat.nlink !== 1n || stat.dev !== entry.dev || stat.ino !== entry.ino ||
        readlinkSync('/proc/self/fd/'+fd) !== join(root,path)) throw Error()
    return {fd,stat}
  } catch {
    if (fd !== undefined) closeSync(fd)
    throw Error(unavailable)
  } finally { closeSync(parent) }
}

export function recheckInput(root:string,path:string,stat:BigIntStats) {
  const current = openInput(root,path)
  try {
    if (inputRevision(current.stat) !== inputRevision(stat)) throw Error(changed)
  } finally { closeSync(current.fd) }
}

export type FileAccess = {
  assignment?:string
  attempt?:string
  scratchRoot?:string
  signal?:AbortSignal
  ready?:()=>void
  invocation?:object
}

export function scratchDirectory(actor:FileAccess) {
  if (!actor.scratchRoot || !actor.attempt || !actor.assignment || actor.invocation)
    throw Error('Expected a file from the active attempt.')
  actor.ready?.()
  return actor.scratchRoot
}

// Positional reads leave the verified descriptor ready for Store to consume.
export function scanFile(fd:number, size:number, consume:(chunk:Buffer)=>void) {
  const block = Buffer.allocUnsafe(Math.min(256*1024,size))
  let offset = 0
  while (offset < size) {
    const n = readSync(fd,block,0,Math.min(block.length,size-offset),offset)
    if (!n) throw Error(changed)
    consume(block.subarray(0,n))
    offset += n
  }
}

function openVersion(store:Store,actor:FileAccess,source:{path:string,rev?:string}) {
  if (actor.invocation) requireViewFile(source.path)
  const scratch = source.path.startsWith('/scratch/')
  const root = scratch ? scratchDirectory(actor) : store.root
  const path = scratch ? source.path.slice('/scratch/'.length) : source.path
  checkPath(path)
  if (/^[a-z][a-z0-9+.-]*:/i.test(source.path)) throw Error('Expected a local file.')
  const {fd,stat} = openInput(root,path)
  try {
    let rev:string
    if (scratch) {
      const digest = createHash('sha256')
      scanFile(fd,Number(stat.size),part=>digest.update(part))
      rev = digest.digest('hex')
    } else rev = incoming(path) ? inputRevision(stat) : store.revision(path)
    if (source.rev !== undefined && rev !== source.rev) throw Error(changed)
    return {fd,stat,ref:{path:source.path,rev},verify:()=>recheckInput(root,path,stat)}
  } catch (error) {
    closeSync(fd)
    throw error
  }
}

export function inspectFile(store:Store,actor:FileAccess,source:{path:string,rev?:string}):FileStat {
  const {fd,stat,ref,verify} = openVersion(store,actor,source)
  try {
    verify()
    return {ref,size:Number(stat.size),mtimeMs:Number(stat.mtimeNs)/1e6}
  } finally { closeSync(fd) }
}

export const agentReadLimit = 4096

export function readData(store:Store,actor:FileAccess,args:FileReadArgs) {
  const {fd,stat,ref,verify} = openVersion(store,actor,args)
  try {
    const size = Number(stat.size)
    const {offset=0,length=actor.assignment ? agentReadLimit : 256*1024} = args
    if (actor.assignment && length > agentReadLimit) throw Error('Expected a byte range of at most '+agentReadLimit+' bytes.')
    if (offset > size) throw Error('Expected an offset within the file.')
    const bytes = args.as === 'bytes'
    if (!bytes && size > 32*1024*1024)
      throw Error('Use read with as=bytes or a script for large files.')
    const data = Buffer.allocUnsafe(bytes ? Math.min(length,size-offset) : size)
    let read = 0
    while (read < data.length) {
      const n = readSync(fd,data,read,data.length-read,offset+read)
      if (!n) throw Error(changed)
      read += n
    }
    verify()
    return {ref,size,offset,data}
  } catch (error) {
    if (error instanceof Error && 'code' in error) throw Error('Cannot read input. Check disk and permissions.')
    throw error
  } finally { closeSync(fd) }
}

export function readFile(store:Store,actor:FileAccess,args:FileReadArgs):ReadTextResult|ReadBytesResult {
  const {ref,size,offset,data} = readData(store,actor,args)
  if (args.as === 'bytes') {
    const end = offset + data.length
    return {ref,size,offset,base64:data.toString('base64'),next:end < size ? end : undefined}
  }
  if (!isUtf8(data) || data.includes(0)) throw Error('Not a UTF-8 text file')
  return {ref,size,text:data.toString()}
}

export function pinVersion(store:Store,source:FileRef,actor:FileAccess) {
  const {fd,verify} = openVersion(store,actor,source)
  closeSync(fd)
  verify()
  return verify
}
