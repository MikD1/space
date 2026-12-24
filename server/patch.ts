import { isUtf8 } from 'node:buffer'
import { checkPath, planSave } from './files.ts'
import type { Store } from './store.ts'
import { type ViewCatalog, variants } from './views.ts'

function conflict(text:string):never {
  throw Error('Patch conflict. Read the current revision and check this fragment.\n'+text.slice(0,600))
}

// Accept a single file per operation so each item in a batch can be
// independently retried, confirmed or undone. Require unique exact context.
export function applyHunks(text:string,lines:string[]) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const source = text.split(/\r?\n/)
  const output:string[] = []
  let cursor = 0, index = 0
  while (index < lines.length) {
    const header = lines[index++]
    if (!/^@@(?: |$)/.test(header)) throw Error('Expected a patch hunk starting with @@')
    const anchor = header.slice(2).trim()
    const before:string[] = [], after:string[] = []
    let end = false
    while (index < lines.length && !lines[index].startsWith('@@')) {
      const row = lines[index++]
      if (row === '*** End of File') { end = true; break }
      if (!/^[ +\-]/.test(row)) throw Error('Expected a context, addition or deletion line')
      if (!row.startsWith('+')) before.push(row.slice(1))
      if (!row.startsWith('-')) after.push(row.slice(1))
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
      if (end && i+before.length < source.length-Number(text.endsWith('\n'))) continue
      if (source[i] !== before[0] || !before.every((s,j) => s === source[i+j])) continue
      if (position !== -1) conflict(text)
      position = i
    }
    if (position === -1) conflict(text)
    output.push(...source.slice(cursor,position),...after)
    cursor = position + before.length
  }
  return output.concat(source.slice(cursor)).join(eol)
}

export function planPatch(store:Store,views:ViewCatalog,base:string,patch:string) {
  const lines = patch.replace(/\r\n/g,'\n').replace(/\n$/,'').split('\n')
  if (lines.shift() !== '*** Begin Patch' || lines.pop() !== '*** End Patch') throw Error('Expected a Codex patch')
  const header = /^\*\*\* (Add|Delete|Update) File: (.+)$/.exec(lines.shift() ?? '')
  if (!header) throw Error('Expected one Add, Update or Delete File header')
  const [,kind,path] = header
  checkPath(path)
  const code = /^\.space\/views\/([^/]+)\/(view\.js|styles\.css|index\.html)$/.exec(path)
  if (code) views.requireCustom(code[1])
  if (!code && (!/\.md$/i.test(path) || /\.view\.md$/i.test(path) || path.startsWith('.space/views/')))
    throw Error('Patch a Markdown note, instruction, skill or shared implementation file.')
  const live = store.read(path)
  if (live !== null && (!Buffer.isBuffer(live) || !isUtf8(live) || live.includes(0))) throw Error('Expected a UTF-8 text file')
  const text = live?.toString() ?? ''
  if (store.revision(path) !== base || (kind === 'Add') !== (live === null)) conflict(text)
  if (kind === 'Delete') {
    if (lines.length) throw Error('Delete one file at a time')
    return {edits:[{path,base,data:null}],implementation:code?.[1],variants:code ? variants(store,code[1]) : undefined}
  }
  if (kind === 'Add' && lines.some(row => !row.startsWith('+'))) throw Error('Expected addition lines')
  const next = kind === 'Add' ? lines.map(row => row.slice(1)).join('\n')+'\n' : applyHunks(text,lines)
  if (next === text) throw Error('The patch leaves the file unchanged.')
  if (!code) return planSave(store,path,base,next)
  const [,implementation,file] = code
  const {html,css,js,api,rev} = views.loadSource(implementation)
  const part = file === 'view.js' ? 'js' : file === 'styles.css' ? 'css' : 'html'
  return views.updateSource(implementation,rev,{html,css,js,api,[part]:next})
}
