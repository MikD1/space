import { basename, dirname } from 'node:path'
import { isUtf8 } from 'node:buffer'
import { z } from 'zod'
import { diffChars } from 'diff'
import type { Entry, Edit, Move } from '../shared/model.ts'
import { parseMarkdown, destination, patch, firstHeading } from '../shared/markdown.ts'
import { rev, type Store } from './store.ts'

export const settings = '.space/settings.json'
const servicePath = /^\.space(?:$|\/(?:pending|chats|assignments|(?:tabs|settings)\.json)(?:\/|$))/i
const isNote = (path: string) => /\.md$/i.test(path) && !/\.view\.md$/i.test(path)
const stem = (path: string) => basename(path).replace(/\.md$/i, '')
export const within = (path: string, parent: string) => path === parent || path.startsWith(parent + '/')
export const viewMetadata = (path: string) => /^\.space\/views\/[^/]+\/view\.md$/.test(path)

export function allowed(path: string) {
  return path.isWellFormed() && path.split('/').every(part =>
    part && !['.', '..', '.git'].includes(part.toLowerCase())) &&
    !/[\\\x00-\x1f]/.test(path) && !servicePath.test(path)
}

export function checkPath(path: string) {
  if (!allowed(path)) throw Error('Protected or invalid path: ' + path)
}

// A destination can create missing parents. Check every new component, including
// the case where a differently cased alias of an existing parent would be made.
export function checkName(tree: Entry[], path: string, except?: string) {
  checkPath(path)
  const parts = path.split('/')
  let key = ''
  for (const [i, part] of parts.entries()) {
    key += (i ? '/' : '') + part
    const parent = i < parts.length - 1
    if (parent && tree.some(e => e.path === key && e.dir)) continue
    const title = parent ? part : part.replace(/(?:\.view)?\.md$/i, '')
    if (!title.trim() || title !== title.trim() || /^[.]|[\\/:*?"<>|\x00-\x1f]/.test(title) ||
        Buffer.byteLength(part) > 255) throw Error('Invalid name: ' + part)
    if (tree.some(e => e.path !== except && e.path.toLowerCase() === key.toLowerCase()))
      throw Error('Name already taken: ' + key)
  }
}

const layout = z.looseObject({ icons: z.record(z.string(), z.string()).default({}) })
function readSettings(store: Store) {
  const data = store.read(settings)
  const value = data === null ? {icons:{}} : layout.parse(JSON.parse(data.toString()))
  return { base: rev(data), value }
}

export function icons(store: Store): Record<string,string> {
  try { return readSettings(store).value.icons }
  catch { return {} }
}

function updateIcons(store: Store, transform: (icons: Map<string,string>) => void): Edit {
  const { base, value } = readSettings(store)
  const items = new Map<string,string>(Object.entries(value.icons))
  transform(items)
  const data = Buffer.from(JSON.stringify({...value, icons: Object.fromEntries(items)}, null, 2) + '\n')
  return { path: settings, base, data }
}

export function iconEdit(store: Store, path: string, icon: string) {
  if (store.revision(path) !== 'dir') throw Error('Expected a folder')
  return updateIcons(store, items => icon ? items.set(path,icon) : items.delete(path))
}

export function removeIcons(store: Store, paths: Set<string>) {
  if (!Object.keys(icons(store)).some(key => paths.has(key))) return []
  return [updateIcons(store, items => {
    for (const path of paths) items.delete(path)
  })]
}

type ReferenceHandler = {
  accepts: (source: string) => boolean
  repair: (source: string, text: string, targets: Map<string,string>, versions?:MoveVersions) => { text: string, references: string[] }
}

// Structured data owns its parser. A handler can rewrite verified source fields
// while keeping free text (for example a quoted passage) byte-for-byte intact.
export const referenceHandlers: ReferenceHandler[] = []

type MoveVersions = (source: string, target: string) => {previous: string, current: string} | undefined

// An unresolved link can start resolving when another file moves into its path.
// Undo leaves that original occurrence alone. Map unchanged destination tokens
// through later prose edits, so a link added after the move can still follow it.
export function originalDestinations(versions: MoveVersions, path: string, target: string, text: string) {
  const saved = versions(path,target)
  const originals = new Map<number,string>()
  if (!saved) return originals
  const { previous, current } = saved
  const a = parseMarkdown(previous,target).links, b = parseMarkdown(current,path).links
  if (a.length !== b.length) return originals
  const retained = diffChars(current,text,{maxEditLength:4096})
  if (!retained) return originals
  let before = 0, after = 0, index = 0
  for (const part of retained) {
    if (!part.removed && !part.added) {
      while (index < b.length && b[index].from < before + part.value.length) {
        const old = a[index], link = b[index++]
        if (link.from < before || link.to > before + part.value.length || old.kind !== link.kind) continue
        originals.set(link.from + after - before, previous.slice(old.from,old.to))
      }
    }
    if (!part.added) before += part.value.length
    if (!part.removed) after += part.value.length
  }
  return originals
}

function rewrite(path: string, text: string, targets: Map<string,string>, existing: Set<string>,
  versions?: MoveVersions) {
  const handler = referenceHandlers.find(handler => handler.accepts(path))
  if (handler) return handler.repair(path,text,targets,versions)
  const source = targets.get(path) ?? path
  const references: string[] = []
  const replacements = []
  let originals: Map<number,string> | undefined
  for (const link of parseMarkdown(text, path).links) {
    if (!existing.has(link.path)) continue
    references.push(link.path)
    const target = targets.get(link.path) ?? link.path
    if (target === link.path && (link.kind === 'wiki' || dirname(source) === dirname(path))) continue
    if (link.kind !== 'wiki' && destination(link, path, link.path) === destination(link, source, target)) continue
    if (versions) {
      originals ??= originalDestinations(versions,path,source,text)
      const original = originals.get(link.from)
      if (original !== undefined) {
        replacements.push({ from: link.from, to: link.to, insert: original })
        continue
      }
    }
    replacements.push({ from: link.from, to: link.to, insert: destination(link, source, target) })
  }
  return { references, text: patch(text, replacements) }
}

function sourceFile(entry: Entry) {
  if (entry.dir) return false
  if (within(entry.path,'.space/views')) return viewMetadata(entry.path)
  return referenceHandlers.some(h => h.accepts(entry.path)) || allowed(entry.path) && isNote(entry.path)
}

function brokenVariant(path:string,data:Edit['data']) {
  return (/\.view\.md$/i.test(path) || viewMetadata(path)) &&
    Buffer.isBuffer(data) && (!isUtf8(data) || data.includes(0))
}

function readText(data: Edit['data'], path: string) {
  if (!Buffer.isBuffer(data) || !isUtf8(data) || data.includes(0)) throw Error('Cannot read Markdown: ' + path)
  return data.toString()
}

export function references(store: Store, targets: Set<string>, outside = true) {
  const tree = store.tree(true), existing = new Set(tree.map(e => e.path)), incoming: string[] = []
  for (const entry of tree) {
    const {path} = entry
    if (!sourceFile(entry) || outside && targets.has(path)) continue
    const data = store.read(path)
    if (brokenVariant(path,data)) continue
    const text = readText(data, path)
    const result = rewrite(path, text, new Map(), existing)
    if (result.references.some(ref => targets.has(ref))) incoming.push(path)
  }
  return incoming
}

export function planMove(store: Store, from: string, to: string, text?: string, base?: string,
  versions?: MoveVersions) {
  checkPath(from)
  checkPath(to)
  const tree = store.tree(true)
  const root = tree.find(e => e.path === from)
  if (!root || base && root.rev !== base) throw Error('Stale revision for ' + from)
  if (within(to,from)) throw Error('Cannot move an item into itself')
  checkName(tree,to,from)
  if (!root.dir && (isNote(from) !== isNote(to) || /\.view\.md$/i.test(from) !== /\.view\.md$/i.test(to)))
    throw Error('Invalid name: keep the file type')
  const entries = [root, ...tree.filter(e => e.path.startsWith(from + '/'))]
  const existing = new Set(tree.map(e => e.path))
  const moves: Move[] = []
  const targets = new Map<string,string>()
  for (const entry of entries) {
    checkPath(entry.path)
    const target = to + entry.path.slice(from.length)
    checkPath(target)
    if (existing.has(target)) throw Error('Name already taken: ' + target)
    moves.push({ from:entry.path, to:target })
    targets.set(entry.path,target)
  }

  const edits: Edit[] = []
  for (const entry of tree) {
    const { path } = entry
    const target = targets.get(path)
    if (!target && !sourceFile(entry)) continue
    let data = store.read(path)
    if (data === null || rev(data) !== entry.rev) throw Error('Stale revision for ' + path)
    if (sourceFile(entry) && !brokenVariant(path,data)) {
      let body = path === from && text !== undefined ? text : readText(data, path)
      if (target && isNote(path) && stem(path) !== stem(target)) {
        const heading = firstHeading(body)
        const previous = versions?.(path,target)
        const synced = !versions || previous && firstHeading(previous.previous)?.text === stem(target)
          && firstHeading(previous.current)?.text === stem(path)
        if (synced && heading && heading.text === stem(path)) body = patch(body, [
          { from: heading.from, to: heading.to, insert: stem(target) }
        ])
      }
      body = rewrite(path,body,targets,existing,versions).text
      data = Buffer.from(body)
    }
    if (target) {
      edits.push({ path:target, base:'absent', data }, { path, base:entry.rev, data:null })
    } else if (rev(data) !== entry.rev) edits.push({ path, base:entry.rev, data })
  }
  if (Object.keys(icons(store)).some(path => targets.has(path))) {
    edits.push(updateIcons(store, items => {
      for (const [path, icon] of items) {
        const target = targets.get(path)
        if (target) {
          items.delete(path)
          items.set(target,icon)
        }
      }
    }))
  }
  return { edits, moves }
}

export function planSave(store: Store, path: string, base: string, text: string) {
  if (!isNote(path) || text.includes('\0') || !text.isWellFormed()) throw Error('Expected a Markdown note')
  const live = store.read(path)
  if (rev(live) !== base) throw Error('Stale revision for ' + path)
  if (live === null) checkName(store.tree(),path)
  else {
    const previous = firstHeading(readText(live,path))
    const current = firstHeading(text)
    if (previous?.text === stem(path) && current && current.text !== previous.text) {
      const title = current.text
      if (!title || /[\\/]/.test(title)) throw Error('Invalid name: ' + title)
      const target = path.slice(0, -basename(path).length) + title + path.slice(-3)
      return planMove(store,path,target,text,base)
    }
  }
  return { edits: [{path,base,data:Buffer.from(text)}] }
}
