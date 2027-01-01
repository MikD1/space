import { isUtf8 } from 'node:buffer'
import { accessSync, closeSync, constants, lstatSync, readdirSync } from 'node:fs'
import { extname } from 'node:path'
import { pdfPath, type FileListArgs, type FileListResult } from '../shared/api.ts'
import { csvPath } from '../shared/csv.ts'
import { indexedNote } from '../shared/search.ts'
import { ordinaryViewFile, validFileFolder } from '../shared/view-files.ts'
import { imageMime } from './file-preview.ts'
import { openParent, inputRevision, scratchDirectory, type FileAccess } from './input-file.ts'
import { allowed } from './files.ts'
import { incoming } from '../shared/incoming.ts'
import { createHash } from 'node:crypto'
import type { Store } from './store.ts'

function fileType(path:string) {
  if (imageMime(path)) return 'image'
  if (pdfPath(path)) return 'pdf'
  if (indexedNote(path)) return 'note'
  if (csvPath(path)) return 'csv'
  return 'other'
}

// Pin each folder before scanning it. No content hash or image read is needed
// to populate the collection, including for files not yet in the store cache.
export function listFiles(store:Store, {folder='',recursive=true,cursor,limit=200,inventory}:FileListArgs, actor:FileAccess):FileListResult {
  const scratch = folder === '/scratch' || folder.startsWith('/scratch/')
  const root = scratch ? scratchDirectory(actor) : store.root
  const base = scratch ? folder.slice('/scratch/'.length) : folder
  const privateFolder = scratch || incoming(folder) || folder.startsWith('.space/')
  if (inventory || (privateFolder ? !actor.assignment || actor.invocation || base && !allowed(base) : !validFileFolder(folder)))
    throw Error('Invalid arguments for files')
  const visible = privateFolder ? allowed : ordinaryViewFile
  const {items,errors}:FileListResult = {items:[],errors:[]}
  const identities = new Map<string,string>()
  const pending = [base]
  while (pending.length) {
    const current = pending.pop()!
    const prefix = current ? current + '/' : ''
    let fd:number|undefined
    try {
      fd = openParent(root,prefix+'entry')
      const directory = '/proc/self/fd/'+fd
      accessSync(directory,constants.X_OK)
      for (const bytes of readdirSync(directory,{encoding:'buffer'})) {
        // Lossy decoding can turn an unrepresentable name into a different real file.
        if (!isUtf8(bytes)) continue
        const name = bytes.toString()
        const local = prefix+name
        const path = scratch ? '/scratch/'+local : local
        if (path.length > 4096 || !(privateFolder ? allowed(local) : validFileFolder(local))) continue
        const file = directory+'/'+name
        try {
          const entry = lstatSync(file,{bigint:true})
          if (entry.isDirectory()) {
            if (recursive) pending.push(local)
          } else if (entry.isFile() && entry.nlink === 1n && visible(local)) {
            accessSync(file,constants.R_OK)
            identities.set(path,inputRevision(entry))
            items.push({path,name,extension:extname(name).slice(1).toLowerCase(),type:fileType(path),
              size:Number(entry.size),mtimeMs:Number(entry.mtimeMs)})
          }
        } catch {
          if (visible(local)) errors.push({path,message:'File unavailable.'})
        }
      }
    } catch {
      if (current === base) throw Error('Folder unavailable.')
      errors.push({path:scratch ? '/scratch/'+current : current,message:'Folder unavailable.'})
    } finally { if (fd !== undefined) closeSync(fd) }
  }
  const byPath = (a:{path:string},b:{path:string}) => a.path.localeCompare(b.path)
  items.sort(byPath)
  errors.sort(byPath)
  if (!cursor && items.length <= limit) return {items,errors}
  const fingerprint = createHash('sha256')
    .update(JSON.stringify([folder,recursive,actor.attempt,items.map(i=>[i.path,identities.get(i.path)]),errors])).digest('hex')
  if (cursor && (cursor.inventory !== fingerprint || cursor.at >= items.length))
    throw Error('Folder inventory changed. Restart the listing.')
  const at = cursor?.at ?? 0
  return {items:items.slice(at,at+limit),errors:at ? [] : errors,
    next:at+limit < items.length ? {at:at+limit,inventory:fingerprint} : undefined}
}
