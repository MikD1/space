import { createHash } from 'node:crypto'
import {
  closeSync, constants, fstatSync, lstatSync, openSync, readlinkSync, readSync, type BigIntStats
} from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { z } from 'zod'
import { incoming } from '../shared/incoming.ts'
import { checkPath } from './files.ts'
import type { Store } from './store.ts'

// Unlike a content digest this also distinguishes a replacement containing
// the same bytes. Enumerating temporary inputs requires no content reads.
export function inputRevision(stat:BigIntStats) {
  return createHash('sha256').update([stat.dev,stat.ino,stat.ctimeNs,stat.mtimeNs,stat.size].join('/')).digest('hex')
}

const flags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
const unavailable = 'Cannot read input. Check the path, permissions and file type. Links are unavailable.'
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

// A response must still fit in a model tool result after Base64 encoding.
const page = 4096
export const readRangeArgs = z.strictObject({
  path:z.string().min(1).max(4096),
  base:z.string().regex(/^[a-f0-9]{64}$/).describe('Current revision from enumerate or snapshot.'),
  offset:z.int().nonnegative().optional().describe('Zero-based byte offset. Start at 0 or continue from next.'),
  length:z.int().positive().max(page).optional().describe('Bytes to read, default 4096.')
})

export function readRange(store:Pick<Store,'root'|'revision'>,args:z.infer<typeof readRangeArgs>) {
  const {path,base,offset=0,length=page} = args
  const {fd,stat} = openInput(store.root,path)
  try {
    if ((incoming(path) ? inputRevision(stat) : store.revision(path)) !== base) throw Error(changed)
    const size = Number(stat.size)
    if (offset > size) throw Error('Expected an offset within the file.')
    const bytes = Buffer.alloc(Math.min(length,size-offset))
    let read = 0
    while (read < bytes.length) {
      const count = readSync(fd,bytes,read,bytes.length-read,offset+read)
      if (!count) throw Error(changed)
      read += count
    }
    recheckInput(store.root,path,stat)
    return {path,rev:base,size,offset,base64:bytes.toString('base64'),next:offset+read < size ? offset+read : undefined}
  } catch (error) {
    if (error instanceof Error && 'code' in error) throw Error('Cannot read input. Check disk and permissions.')
    throw error
  } finally { closeSync(fd) }
}
