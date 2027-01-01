import { isUtf8 } from 'node:buffer'
import { accessSync, closeSync, constants, lstatSync, readdirSync } from 'node:fs'
import { extname } from 'node:path'
import { pdfPath, type FileListArgs, type FileListResult } from '../shared/api.ts'
import { csvPath } from '../shared/csv.ts'
import { indexedNote } from '../shared/search.ts'
import { ordinaryViewFile, validFileFolder } from '../shared/view-files.ts'
import { imageMime } from './file-preview.ts'
import { openParent } from './input-file.ts'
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
export function listFiles(store:Store, {folder='',recursive=true}:FileListArgs):FileListResult {
  const {items,errors}:FileListResult = {items:[],errors:[]}
  const pending = [folder]
  while (pending.length) {
    const current = pending.pop()!
    const prefix = current ? current + '/' : ''
    let fd:number|undefined
    try {
      fd = openParent(store.root,prefix+'entry')
      const directory = '/proc/self/fd/'+fd
      accessSync(directory,constants.X_OK)
      for (const bytes of readdirSync(directory,{encoding:'buffer'})) {
        // Lossy decoding can turn an unrepresentable name into a different real file.
        if (!isUtf8(bytes)) continue
        const name = bytes.toString()
        const path = prefix+name
        if (!validFileFolder(path)) continue
        const file = directory+'/'+name
        try {
          const entry = lstatSync(file,{bigint:true})
          if (entry.isDirectory()) {
            if (recursive) pending.push(path)
          } else if (entry.isFile() && entry.nlink === 1n && ordinaryViewFile(path)) {
            accessSync(file,constants.R_OK)
            items.push({path,name,extension:extname(name).slice(1).toLowerCase(),type:fileType(path),
              size:Number(entry.size),mtimeMs:Number(entry.mtimeMs)})
          }
        } catch {
          if (ordinaryViewFile(path)) errors.push({path,message:'File unavailable.'})
        }
      }
    } catch {
      if (current === folder) throw Error('Folder unavailable.')
      errors.push({path:current,message:'Folder unavailable.'})
    } finally { if (fd !== undefined) closeSync(fd) }
  }
  const byPath = (a:{path:string},b:{path:string}) => a.path.localeCompare(b.path)
  return {items:items.sort(byPath),errors:errors.sort(byPath)}
}
