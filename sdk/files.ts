import type {
  FileCreateArgs, FileListArgs, FileListResult, FileReadArgs, FileRef, FileReplaceArgs,
  FileStat, ReadBytesResult, ReadTextResult
} from '../shared/api.ts'
import type { Binding } from '../shared/bridge.ts'
import { requireViewFile, requireViewOperation, validFileFolder } from '../shared/view-files.ts'
import type { Query } from './collections.ts'

type Bytes = Omit<ReadBytesResult,'base64'> & {bytes:Uint8Array<ArrayBuffer>}

// Used by the trusted editor too. The caller supplies the authorized connection.
// Never join data from different files or revisions, even after a short page.
export async function readBytes(query:Query, args:FileReadArgs, signal?:AbortSignal, maxSize?:number):Promise<Bytes> {
  const {path,rev,offset=0,length:requested} = args
  let page = await query('read',{...args,as:'bytes'}) as ReadBytesResult
  signal?.throwIfAborted()
  const {ref,size} = page
  if (maxSize !== undefined && size > maxSize) throw Error('Image too large to display.')
  const length = Math.min(size - offset,requested ?? size)
  const bytes = new Uint8Array(length)
  let written = 0
  for (;;) {
    signal?.throwIfAborted()
    if (page.ref.path !== path || page.ref.rev !== (rev ?? ref.rev) ||
        page.size !== size || page.offset !== offset + written)
      throw Error('File changed. Restart the read.')
    const raw = atob(page.base64)
    for (let i=0;i<raw.length;i++) bytes[written++] = raw.charCodeAt(i)
    const {next} = page
    if (written > length || (offset + written < size ? next !== offset + written || !raw.length : next !== undefined))
      throw Error('Invalid byte range.')
    if (written === length) return {ref,size,offset,bytes,...(next === undefined ? {} : {next})}
    page = await query('read',{...ref,as:'bytes',offset:next,
      ...(requested === undefined ? {} : {length:length-written})}) as ReadBytesResult
  }
}

export function fileReaders(query:Query, signal?:AbortSignal) {
  async function list({folder='',recursive=true,cursor,...options}:Omit<FileListArgs,'inventory'> = {}) {
    if (!validFileFolder(folder) || 'inventory' in options) throw Error('A view can only list ordinary workspace folders.')
    const {items,errors}:FileListResult = {items:[],errors:[]}
    do {
      const args = {folder,recursive,...options,...(cursor === undefined ? {} : {cursor})}
      const page = await query('files',args) as FileListResult
      signal?.throwIfAborted()
      if (page.next && (page.next.at <= (cursor?.at ?? 0) || cursor && cursor.inventory !== page.next.inventory))
        throw Error('Folder inventory changed. Restart the listing.')
      items.push(...page.items)
      for (const error of page.errors) errors.push(error)
      cursor = page.next
    } while (cursor)
    return {items,errors}
  }

  async function stat(args:{path:string}) {
    requireViewFile(args.path)
    return query('stat',args) as Promise<FileStat>
  }

  function read(args:FileReadArgs & {as:'bytes'}):Promise<Bytes>
  function read(args:FileReadArgs & {as?:'text'}):Promise<ReadTextResult>
  async function read(args:FileReadArgs) {
    requireViewFile(args.path)
    return args.as === 'bytes' ? readBytes(query,args,signal) : query('read',args) as Promise<ReadTextResult>
  }
  return {list,stat,read}
}

// These helpers only describe operations. The trusted host validates the
// published arguments again and binds them to a particular input or invocation.
function operation<T extends {path:string}>(action:Binding['action']) {
  return (name:string, description:string, args:T):Binding => {
    requireViewOperation(args)
    return {name,description,action,args}
  }
}

export const fileActions = {
  create:operation<Omit<FileCreateArgs,'inputs'>>('create'),
  replace:operation<Omit<FileReplaceArgs,'inputs'>>('replace'),
  move:operation<FileRef & {to:string}>('move'),
  delete:operation<FileRef>('delete')
}
