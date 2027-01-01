import { isUtf8 } from 'node:buffer'
import { csvPath, joinCsvText } from '../shared/csv.ts'
import { checkPermanent, planSave, readCsvSource } from './files.ts'
import { rev, type Store } from './store.ts'
import { type ViewCatalog, variants } from './views.ts'

function conflict(text:string):never {
  throw Error('Patch conflict. Read the current revision and check this fragment.\n'+text.slice(0,600))
}

// Accept a single file per operation so each item in a batch can be
// independently retried or undone. Require unique exact context.
export function applyHunks(text:string,lines:string[],csv=false) {
  // Keep the original breaks in untouched CSV lines, including context
  // lines. A quoted field may contain LF even when records use CRLF.
  const breaks = csv ? /\r\n?|\n/g : /\r?\n/g
  const endings = csv ? text.match(breaks) : undefined
  const eol = endings?.[0] ?? (text.includes('\r\n') ? '\r\n' : '\n')
  const source = text.split(breaks)
  const output:string[] = []
  function append(line:number) {
    output.push(source[line],endings?.[line] ?? eol)
  }
  let cursor = 0, index = 0
  while (index < lines.length) {
    const header = lines[index++]
    if (!/^@@(?: |$)/.test(header)) throw Error('Expected a patch hunk starting with @@')
    const anchor = header.slice(2).trim()
    const before:string[] = [], after:{line:string,index?:number}[] = []
    let replaced = 0
    let end = false
    while (index < lines.length && !lines[index].startsWith('@@')) {
      const row = lines[index++]
      if (row === '*** End of File') { end = true; break }
      if (!/^[ +\-]/.test(row)) throw Error('Expected a context, addition or deletion line')
      const line = row.slice(1)
      if (row.startsWith('+')) {
        // A replaced line may end inside a quoted field. Keep that break
        // even if the record separator elsewhere in the file is different.
        after.push({line,index:replaced < before.length ? replaced++ : undefined})
      } else {
        if (row.startsWith(' ')) {
          after.push({line,index:before.length})
          replaced = before.length + 1
        }
        before.push(line)
      }
    }
    if (!before.length) throw Error('Include at least one original line for context.')
    let position = -1
    let start = cursor
    if (anchor) {
      const line = source.indexOf(anchor,cursor)
      if (line < 0 || source.indexOf(anchor,line+1) >= 0) conflict(text)
      start = line + 1
    }
    for (let i=start;i<=source.length-before.length;i++) {
      if (end && i+before.length < source.length-Number(text.endsWith('\n') || csv && text.endsWith('\r'))) continue
      if (source[i] !== before[0] || !before.every((s,j) => s === source[i+j])) continue
      if (position !== -1) conflict(text)
      position = i
    }
    if (position === -1) conflict(text)
    while (cursor < position) append(cursor++)
    for (const item of after)
      output.push(item.line, item.index === undefined ? eol : endings?.[position+item.index] ?? eol)
    cursor = position + before.length
  }
  while (cursor < source.length) append(cursor++)
  output.pop()
  return csv ? joinCsvText(output) : output.join('')
}

export function planPatch(store:Store,views:ViewCatalog,base:string,patch:string) {
  const lines = patch.replace(/\r\n/g,'\n').replace(/\n$/,'').split('\n')
  if (lines.shift() !== '*** Begin Patch' || lines.pop() !== '*** End Patch') throw Error('Expected a Codex patch')
  const header = /^\*\*\* (Add|Delete|Update) File: (.+)$/.exec(lines.shift() ?? '')
  if (!header) throw Error('Expected one Add, Update or Delete File header')
  const [,kind,path] = header
  checkPermanent(path)
  const code = /^\.space\/views\/([^/]+)\/(view\.js|styles\.css|index\.html)$/.exec(path)
  if (code) views.requireCustom(code[1])
  const csv = csvPath(path)
  if (!code && !csv && (!/\.md$/i.test(path) || /\.view\.md$/i.test(path) || path.startsWith('.space/views/')))
    throw Error('Patch a Markdown note, CSV, instruction, skill or shared implementation file.')
  const live = csv ? readCsvSource(store,path) : store.read(path)
  if (live !== null && (!Buffer.isBuffer(live) || !isUtf8(live) || live.includes(0))) throw Error('Expected a UTF-8 text file')
  const text = live?.toString() ?? ''
  if (rev(live) !== base || (kind === 'Add') !== (live === null)) conflict(text)
  if (kind === 'Delete') {
    if (lines.length) throw Error('Delete one file at a time')
    return {edits:[{path,base,data:null}],implementation:code?.[1],variants:code ? variants(store,code[1]) : undefined}
  }
  if (kind === 'Add' && lines.some(row => !row.startsWith('+'))) throw Error('Expected addition lines')
  const next = kind === 'Add' ? lines.map(row => row.slice(1)).join('\n')+'\n' : applyHunks(text,lines,csv)
  if (next === text) throw Error('The patch leaves the file unchanged.')
  if (!code) return planSave(store,path,base,next)
  const [,implementation,file] = code
  const {html,css,js,api,rev:sourceRev} = views.loadSource(implementation)
  const part = file === 'view.js' ? 'js' : file === 'styles.css' ? 'css' : 'html'
  return views.updateSource(implementation,sourceRev,{html,css,js,api,[part]:next})
}
