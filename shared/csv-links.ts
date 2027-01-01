import { csvPath, type parseCsv } from './csv.ts'
import { incoming } from './incoming.ts'

// CSV cells name files directly. Neither URL decoding nor Markdown fragments
// apply, and attachments are the only linkable files under the service folder.
export function csvLinkPath(path:string) {
  return path.length <= 4096 && path.isWellFormed() && !/[\\\x00-\x1f]/.test(path) &&
    !incoming(path) && (!/^\.space(?:\/|$)/i.test(path) || path.startsWith('.space/attachments/')) &&
    path.split('/').every(part => part && !['.','..','.git'].includes(part.toLowerCase()))
}

export function csvLinkTarget(source:string, value:string):string|undefined {
  if (!(value.startsWith('./') || value.startsWith('../')) || !csvPath(source)) return
  const parts = source.split('/').slice(0,-1)
  const segments = value.split('/')
  if (['.','..'].includes(segments.at(-1)!)) return
  for (const part of segments) {
    if (!part || part.toLowerCase() === '.git' || /[\\\x00-\x1f]/.test(part)) return
    if (parts.length === 1 && parts[0].toLowerCase() === '.space' && part !== 'attachments') return
    if (part === '..') {
      if (!parts.pop()) return
    } else if (part !== '.') parts.push(part)
  }
  const target = parts.join('/')
  if (csvLinkPath(target)) return target
}

export function* csvLinks(source:string, table:ReturnType<typeof parseCsv>) {
  for (const [row,fields] of table.rows.entries()) {
    for (const [column,value] of fields.entries()) {
      const target = csvLinkTarget(source,value)
      if (target) yield {row,column,value,target}
    }
  }
}
