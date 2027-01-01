import { csvLinkPath } from './csv-links.ts'
import type { FileSource } from './api.ts'

// Known shared attachments can be linked. Folder queries only see ordinary files.
export function validFileFolder(path:string) {
  return path === '' || (csvLinkPath(path) && !/^(?:\.space(?:\/|$)|[a-z][a-z0-9+.-]*:)/i.test(path))
}

export function ordinaryViewFile(path:string) {
  return path !== '' && validFileFolder(path) && !/\.view\.md$/i.test(path)
}

export function requireViewFile(path:string) {
  if (!ordinaryViewFile(path)) throw Error('A view can only access ordinary workspace files.')
}

export function requireViewOperation(args:{path:string,rev?:string,to?:string,from?:FileSource}) {
  requireViewFile(args.path)
  if (args.rev === 'dir') throw Error('A view can only move or delete a regular file.')
  if (args.to !== undefined) requireViewFile(args.to)
  if (args.from && 'path' in args.from) requireViewFile(args.from.path)
}
