import { fromMarkdown, type Handle } from 'mdast-util-from-markdown'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { gfm } from 'micromark-extension-gfm'
import type { State, Tokenizer } from 'micromark-util-types'
import { visit } from 'unist-util-visit'

type Range = { from: number, to: number }
export type Heading = Range & { depth: number, text: string, lineFrom: number, lineTo: number }
type Target = Range & { kind: 'wiki' | 'link' | 'image', path: string, suffix?: string }
export type Link = Target
export type Task = Range & {
  box: number, text: string, heading: string, done: boolean, due: string | null,
  dateFrom: number, dateTo: number
}

declare module 'micromark-util-types' {
  interface TokenTypeMap { wiki: 'wiki' }
}
declare module 'mdast' {
  interface Data { destination?: Range, wiki?: boolean, target?: Target, task?: Task }
}

// A wiki path is literal, even if it contains Markdown punctuation. Micromark
// handles escapes, code spans, fenced examples and HTML blocks before this rule.
const tokenize: Tokenizer = (effects, ok, fail) => {
  let nested = 0
  const escaped: State = code => {
    if (code !== 91 && code !== 93) return fail(code)
    effects.consume(code)
    return body
  }
  const close: State = code => {
    if (code !== 93) return body(code)
    effects.consume(code)
    effects.exit('wiki')
    return ok
  }
  const body: State = code => {
    if (code === null || code < 0) return fail(code)
    effects.consume(code)
    if (code === 92) return escaped
    if (code === 91) nested++
    if (code === 93) {
      if (!nested) return close
      nested--
    }
    return body
  }
  return code => {
    effects.enter('wiki')
    effects.consume(code)
    return code => {
      if (code !== 91) return fail(code)
      effects.consume(code)
      return body
    }
  }
}

const wiki: Handle = function (token) {
  const url = this.sliceSerialize(token).slice(2, -2).replace(/\\([\[\]])/g, '$1')
  const destination = {from: token.start.offset + 2, to: token.end.offset - 2}
  this.enter({type: 'link', url, children: [], data: {destination, wiki: true}}, token)
  this.exit(token)
}

// Use the original destination token, excluding angle brackets, title and label.
const locate: Handle = function (token) {
  const node = this.stack.at(-1)!
  if ('url' in node) node.data = {destination: {from: token.start.offset, to: token.end.offset}}
  this.buffer()
}

const options = {
  extensions: [gfm(), {text: {91: {tokenize}}}],
  mdastExtensions: [gfmFromMarkdown(), {enter: {
    wiki, resourceDestinationString: locate, definitionDestinationString: locate
  }}]
}

function relativeTarget(source: string, url: string) {
  const parts = source.split('/').slice(0, -1)
  if (!url || /^(?:\/|[a-z][a-z\d+.-]*:)/i.test(url)) return
  try {
    for (const raw of url.split('/')) {
      const part = decodeURIComponent(raw)
      if (!part || /[\\/\0]/.test(part)) return
      if (part === '..') {
        if (!parts.pop()) return
      } else if (part !== '.') parts.push(part)
    }
  } catch { return }
  return parts.join('/')
}

export function destination(link: Pick<Link, 'kind' | 'suffix'>, source: string, target: string) {
  if (link.kind === 'wiki') {
    const name = target.replace(/\.md$/i, '')
    // Keep balanced names like [[Plan [A]]] readable. Escape unmatched
    // brackets so the parser can distinguish them from the closing pair.
    let depth = 0
    for (const char of name) {
      if (char === '[') depth++
      if (char === ']' && --depth < 0) break
    }
    return depth === 0 ? name : name.replace(/[\[\]]/g, '\\$&')
  }
  const directory = source.split('/').slice(0, -1)
  const parts = target.split('/')
  while (directory.length && directory[0] === parts[0]) {
    directory.shift()
    parts.shift()
  }
  return '../'.repeat(directory.length) + parts.map(part => encodeURIComponent(part)
    .replaceAll('(', '%28').replaceAll(')', '%29')).join('/') + (link.suffix ?? '')
}

export function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function localDate(date = new Date()) {
  return [date.getFullYear().toString().padStart(4, '0'), date.getMonth() + 1, date.getDate()]
    .map(part => String(part).padStart(2, '0')).join('-')
}

export function addDays(value: string, count = 1) {
  if (!validDate(value)) throw Error('Invalid calendar date.')
  const day = new Date(value + 'T00:00:00Z')
  day.setUTCDate(day.getUTCDate() + count)
  const result = day.toISOString().slice(0, 10)
  if (!validDate(result)) throw Error('Date outside the calendar.')
  return result
}

function taskLine(text: string, from: number, start: number, heading: string): Task | undefined {
  const to = start + /^[^\r\n]*/.exec(text.slice(start))![0].length
  const marker = /^(?:[-+*]|\d+[.)])[ \t]+(\[[ xX]\])(?=[ \t])/.exec(text.slice(start, to))
  if (!marker) return
  const box = start + marker[0].length - 3
  const body = text.slice(box + 3, to).trimEnd()
  const dateTo = box + 3 + body.length
  const match = /[ \t]📅 (\d{4}-\d{2}-\d{2})$/u.exec(body)
  const due = match && validDate(match[1]) ? match[1] : null
  const dateFrom = due ? dateTo - match![0].length : dateTo
  return {box, from, to, text: text.slice(box + 3, dateFrom).trim(), heading, done: marker[1] !== '[ ]',
    due, dateFrom, dateTo}
}

export function parseMarkdown(text: string, source = '') {
  const root = fromMarkdown(text, options)
  const headings: Heading[] = [], links: Link[] = [], tasks: Task[] = []
  const definitions = new Map<string, {url: string, target?: Link}>()
  // Micromark consumes an optional UTF-8 BOM before it starts counting.
  if (text.startsWith('\ufeff')) visit(root, node => {
    const {start, end} = node.position!
    start.offset!++
    end.offset!++
    if (node.data?.destination) {
      node.data.destination.from++
      node.data.destination.to++
    }
  })
  visit(root, node => {
    const {start, end} = node.position!
    const offset = start.offset!
    if (node.type === 'heading') {
      const lineTo = end.offset!
      const from = node.children[0]?.position!.start.offset ?? lineTo
      const to = node.children.at(-1)?.position!.end.offset ?? from
      headings.push({depth: node.depth, text: text.slice(from, to), from, to, lineFrom: offset, lineTo})
    } else if (node.type === 'listItem' && typeof node.checked === 'boolean') {
      const task = taskLine(text, offset - start.column + 1, offset, headings.at(-1)?.text ?? '')
      if (task) {
        node.data = {task}
        tasks.push(task)
      }
    } else if ('url' in node && node.data?.destination) {
      const range = node.data.destination
      const url = node.url
      let target: Link | undefined
      if (node.data.wiki) {
        if (url && !url.split('/').some(part => !part || part === '.' || part === '..' || part.includes('\\'))) {
          target = {...range, kind: 'wiki', path: url + '.md'}
        }
      } else {
        const suffix = /[?#].*$/.exec(url)?.[0] ?? ''
        const path = relativeTarget(source, url.slice(0, url.length - suffix.length))
        if (path) target = {...range, kind: node.type === 'image' ? 'image' : 'link', path, suffix}
      }
      if (target) {
        node.data.target = target
        links.push(target)
      }
      if (node.type === 'definition' && !definitions.has(node.identifier)) definitions.set(node.identifier, {url, target})
    }
  })
  return {root, headings, links, tasks, definitions}
}

export function firstHeading(text: string) {
  return parseMarkdown(text).headings.find(heading => heading.depth === 1)
}

export function patch(text: string, edits: (Range & {insert: string})[]) {
  let output = '', cursor = 0
  for (const {from, to, insert} of edits.toSorted((a, b) => a.from - b.from)) {
    if (from < cursor || to < from || to > text.length) throw Error('Overlapping or invalid Markdown edits.')
    output += text.slice(cursor, from) + insert
    cursor = to
  }
  return output + text.slice(cursor)
}

export type TaskEdit = {done: boolean} | {due: string | null} | {postpone: true}
export function changeTask(text: string, box: number, edit: TaskEdit) {
  const task = parseMarkdown(text).tasks.find(task => task.box === box)
  if (!task) throw Error('Task changed. Refresh the note.')
  if ('done' in edit) {
    if (task.done === edit.done) return text
    return patch(text, [{from: box + 1, to: box + 2, insert: edit.done ? 'x' : ' '}])
  }
  if ('postpone' in edit && (task.done || !task.due)) throw Error('Only open, dated tasks can be postponed.')
  const due = 'due' in edit ? edit.due : addDays(task.due!)
  if (due !== null && !validDate(due)) throw Error('Invalid calendar date.')
  if (due === task.due) return text
  if (task.due && due) return patch(text, [{from: task.dateTo - 10, to: task.dateTo, insert: due}])
  return patch(text, [{from: task.dateFrom, to: task.dateTo, insert: due ? ' 📅 ' + due : ''}])
}
