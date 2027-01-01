import { basename, dirname, relative } from 'node:path'
import { isUtf8 } from 'node:buffer'
import { z } from 'zod'
import { diffArrays, diffChars } from 'diff'
import { personalGuidance } from '../shared/agent.ts'
import { incoming } from '../shared/incoming.ts'
import { csvField, csvLimit, csvPath, csvRecords, csvText, parseCsv } from '../shared/csv.ts'
import { csvLinkPath, csvLinks, csvLinkTarget } from '../shared/csv-links.ts'
import type { Entry, Edit, Move } from '../shared/model.ts'
import type { ModelSettings } from '../shared/api.ts'
import { modelChoice, sameChoice, type ModelChoice } from '../shared/models.ts'
import { parseMarkdown, destination, patch, firstHeading } from '../shared/markdown.ts'
import { gitOutputLimit, rev, type Store } from './store.ts'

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

export function checkPermanent(path:string) {
  checkPath(path)
  if (incoming(path)) throw Error('Use the Incoming actions for temporary files.')
}

const maxNameBytes = 255

// Pick the name against the current tree. Several pastes or windows can share
// the same stale browser listing.
export function availableUploadPath(tree: Entry[], path: string, extension: string) {
  const folder = path.slice(0, path.lastIndexOf('/') + 1)
  let stem = path.slice(folder.length, -extension.length)
  const names = new Set<string>()
  for (const entry of tree) {
    if (entry.path.startsWith(folder)) names.add(entry.path.toLowerCase())
  }
  for (let count = 2; names.has(path.toLowerCase()); count++) {
    const suffix = ' ' + count + extension
    // Drop whole code points only when the suffix needs more space.
    while (Buffer.byteLength(stem + suffix) > maxNameBytes) stem = stem.replace(/.$/su, '')
    path = folder + stem + suffix
  }
  return path
}

// A destination can create missing parents. Check every new component, including
// the case where a differently cased alias of an existing parent would be made.
export function checkName(tree: Entry[], path: string, except?: string) {
  checkPermanent(path)
  const parts = path.split('/')
  let key = ''
  for (const [i, part] of parts.entries()) {
    key += (i ? '/' : '') + part
    const parent = i < parts.length - 1
    if (parent && tree.some(e => e.path === key && e.dir)) continue
    const title = parent ? part : part.replace(/(?:\.view)?\.md$/i, '')
    if (!title.trim() || title !== title.trim() || /^[.]|[\\/:*?"<>|\x00-\x1f]/.test(title) ||
        Buffer.byteLength(part) > maxNameBytes) throw Error('Invalid name: ' + part)
    if (tree.some(e => e.path !== except && e.path.toLowerCase() === key.toLowerCase()))
      throw Error('Name already taken: ' + key)
  }
}

const layout = z.looseObject({ icons: z.record(z.string(), z.string()).default({}) })
const choices = z.looseObject({}).default({})
const optionalChoice = modelChoice.optional()
const invalidSettings = 'Cannot read workspace settings. Check .space/settings.json.'
const settingsData = (value:unknown) => Buffer.from(JSON.stringify(value,null,2) + '\n')

function parseSettings(data:Edit['data']) {
  try {
    if (data === null) return layout.parse({})
    if (Buffer.isBuffer(data) && isUtf8(data)) return layout.parse(JSON.parse(data.toString()))
  } catch { /* Do not include file contents in diagnostics. */ }
  throw Error(invalidSettings)
}

function readSettings(store: Store) {
  const data = store.read(settings)
  return { base: rev(data), value:parseSettings(data) }
}

// Check each preference separately. An invalid edit to one mode must not
// change the other mode's selection or turn it into an implicit default.
function publicChoices(value:unknown, base:string):ModelSettings {
  try {
    const raw = choices.parse(value)
    const chat = optionalChoice.safeParse(raw.chat), overlay = optionalChoice.safeParse(raw.overlay)
    if (chat.success && overlay.success) return {base,chat:chat.data,overlay:overlay.data}
    if (chat.success || overlay.success) {
      const invalidScope = chat.success ? 'overlay' : 'chat'
      const name = chat.success ? 'Search Space' : 'Chat'
      return {base,chat:chat.data,overlay:overlay.data,invalidScope,
        error:'Cannot read the '+name+' default. Check .space/settings.json.'}
    }
  } catch { /* The whole codex section is invalid. */ }
  return {base,error:invalidSettings}
}

export function workspaceSettings(store:Store): {icons:Record<string,string>,codex:ModelSettings} {
  try {
    const {base,value} = readSettings(store)
    return {icons:value.icons,codex:publicChoices(value.codex,base)}
  } catch { return {icons:{},codex:{base:'invalid',error:invalidSettings}} }
}

// Agent history can describe public preferences without disclosing unrelated
// fields from the protected settings file, even in an older revision.
export function settingsPreview(text:string|null) {
  if (text === null) return null
  try {
    const value = parseSettings(Buffer.from(text))
    const {chat,overlay} = publicChoices(value.codex,'')
    return settingsData({icons:value.icons,codex:{chat,overlay}}).toString()
  } catch { return '[Invalid settings]' }
}

export function modelSettings(store:Store) {
  return workspaceSettings(store).codex
}

function setChoice(value:z.infer<typeof layout>, scope:'chat'|'overlay', choice?:ModelChoice|null) {
  const codex = choices.parse(value.codex)
  optionalChoice.parse(codex[scope])
  if (choice) codex[scope] = choice
  else delete codex[scope]
  if (Object.keys(codex).length) value.codex = codex
  else delete value.codex
}

export function modelEdit(store:Store, base:string, scope:'chat'|'overlay', choice:ModelChoice|null):Edit {
  const saved = readSettings(store)
  if (saved.base !== base) throw Error('Stale revision for workspace settings. Review the current selection.')
  try { setChoice(saved.value,scope,choice) }
  catch { throw Error(invalidSettings) }
  return {path:settings,base,data:settingsData(saved.value)}
}

// Model and effort form one preference. A text patch could accidentally
// combine a restored model with a newer effort, or remove unrelated settings.
export function reverseSettings(from:Edit['data'], to:Edit['data'], live:Edit['data'], action:string) {
  try {
    const source = parseSettings(from), target = parseSettings(to), current = parseSettings(live)
    if (action === 'setModel') {
      const [a,b,c] = [source,target,current].map(s => choices.parse(s.codex))
      for (const scope of ['chat','overlay'] as const) {
        if (JSON.stringify(a[scope]) === JSON.stringify(b[scope])) continue
        if (!sameChoice(optionalChoice.parse(a[scope]),optionalChoice.parse(c[scope]))) return
        setChoice(current,scope,optionalChoice.parse(b[scope]))
      }
    } else if (action === 'icon' || action === 'delete') {
      const [a,b,icons] = [source,target,current].map(s => new Map(Object.entries(s.icons)))
      for (const path of new Set([...a.keys(),...b.keys()])) {
        const before = a.get(path), after = b.get(path)
        if (before === after) continue
        if (icons.get(path) !== before) return
        if (after === undefined) icons.delete(path)
        else icons.set(path,after)
      }
      current.icons = Object.fromEntries(icons)
    } else return
    return settingsData(current)
  } catch { /* Keep malformed or unrecognized settings intact. */ }
}

function updateIcons(store: Store, transform: (icons: Map<string,string>) => void): Edit {
  const { base, value } = readSettings(store)
  const items = new Map<string,string>(Object.entries(value.icons))
  transform(items)
  const data = settingsData({...value, icons: Object.fromEntries(items)})
  return { path: settings, base, data }
}

export function iconEdit(store: Store, path: string, icon: string) {
  if (store.revision(path) !== 'dir') throw Error('Expected a folder')
  return updateIcons(store, items => icon ? items.set(path,icon) : items.delete(path))
}

export function removeIcons(store: Store, paths: Set<string>) {
  if (!Object.keys(workspaceSettings(store).icons).some(key => paths.has(key))) return []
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

type MoveVersions = (source: string, target: string) => {
  previous:string, current:string, previousPath?:string, currentPath?:string
} | undefined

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

function tryCsvRecords(text:string) {
  try { return csvRecords(text) }
  catch { /* Invalid tables can still be moved as ordinary files. */ }
}

// Match complete records first. A deleted row and a retained row can have
// identical paths after a move, but different titles and different origins.
function retainedFields(before:string[][], live:string[][]) {
  const positions = new Map<string,number[]>()
  for (let i=before.length-1;i>=0;i--) {
    const key = JSON.stringify(before[i])
    const rows = positions.get(key) ?? []
    rows.push(i)
    positions.set(key,rows)
  }
  const retained = new Map<number,number>()
  const used = new Set<number>()
  const unmatched:number[] = []
  for (const [i,row] of live.entries()) {
    const prior = positions.get(JSON.stringify(row))?.pop()
    if (prior === undefined) {
      for (let c=0;c<row.length;c++) unmatched.push(i*row.length+c)
    } else {
      used.add(prior)
      for (let c=0;c<row.length;c++) retained.set(i*row.length+c,prior*row.length+c)
    }
  }
  // Also recognize intact cells in records whose other values were edited.
  if (!unmatched.length) return retained
  const remaining = before.flatMap((row,i) => used.has(i) ? [] : row.map((_,c) => i*row.length+c))
  const a = before.flat(), b = live.flat()
  const matches = diffArrays(remaining.map(i => a[i]),unmatched.map(i => b[i]),{maxEditLength:1024})
  if (!matches) {
    for (const [i,field] of unmatched.entries())
      if (a[remaining[i]] === b[field]) retained.set(field,remaining[i])
    return retained
  }
  let source = 0, target = 0
  for (const part of matches) {
    const count = part.value.length
    if (!part.removed && !part.added)
      for (let i=0;i<count;i++) retained.set(unmatched[target+i],remaining[source+i])
    if (!part.added) source += count
    if (!part.removed) target += count
  }
  return retained
}

// A later folder move can change the spelling of both the repaired and
// originally missing link. Match them by workspace path across directories.
function originalFields(saved:ReturnType<MoveVersions>, text:string, live:ReturnType<typeof csvRecords>,
  path:string, destination:string) {
  if (!saved) return []
  const before = tryCsvRecords(saved.previous)
  if (!before || before.sep !== live.sep) return []
  const fields = (data:typeof live) => data.records.slice(1).map(row => row.fields)
  const original = fields(before).flat()
  const historical = saved.currentPath ?? path
  const moved = dirname(historical) !== dirname(path)
  const rebase = dirname(saved.previousPath ?? destination) !== dirname(destination)
  if (!moved && !rebase && saved.current === text) return original
  const after = tryCsvRecords(saved.current)
  if (!after || after.sep !== live.sep) return []
  const old = fields(after).flat(), current = fields(live).flat()
  if (old.length !== original.length) return []
  function keys(data:typeof live, source:string) {
    if (!moved) return fields(data)
    const keys = fields(data).map(row => row.slice())
    for (const {row,column,target} of csvLinks(source,parseCsv(data))) keys[row][column] = '\0' + target
    return keys
  }
  const result:(string|undefined)[] = []
  for (const [i,prior] of retainedFields(keys(after,historical),keys(live,path))) {
    if (original[prior] === old[prior]) result[i] = current[i]
    else if (!rebase) result[i] = original[prior]
  }
  return result
}

function rewriteCsv(path:string, text:string, targets:Map<string,string>, existing:Map<string,Entry>,
  versions?:MoveVersions) {
  const records = tryCsvRecords(text)
  const references:string[] = []
  const source = targets.get(path) ?? path
  if (!records || !csvPath(source)) return {text,references}
  const data = parseCsv(records)
  let originals:ReturnType<typeof originalFields>|undefined
  let remaining = csvLimit
  for (const {row,column,value,target} of csvLinks(path,data)) {
    const file = existing.get(target)
    if (!file || file.dir || file.rev === 'unreadable') continue
    references.push(file.path)
    const next = targets.get(target) ?? target
    if (next === target && dirname(source) === dirname(path)) continue
    if (!csvLinkPath(next)) continue
    if (versions) originals ??= originalFields(versions(path,source),text,records,path,source)
    const fields = records.records[row+1].fields
    const original = originals?.[row*fields.length+column]
    if (original !== undefined) fields[column] = original
    else {
      if (csvLinkTarget(source,value) === next) continue
      const link = relative(dirname(source),next)
      fields[column] = csvField(link.startsWith('../') ? link : './' + link,records.sep,fields[column])
    }
    // Bound the replacements before joining a table with many repeated links.
    remaining -= fields[column].length
    if (remaining < 0) throw Error('Link repairs would exceed the CSV size limit for ' + path)
  }
  return {text:remaining === csvLimit ? text : csvText(records),references}
}

function rewrite(path: string, text: string, targets: Map<string,string>, existing: Map<string,Entry>,
  versions?: MoveVersions) {
  if (csvPath(path)) return rewriteCsv(path,text,targets,existing,versions)
  const handler = referenceHandlers.find(handler => handler.accepts(path))
  if (handler) return handler.repair(path,text,targets,versions)
  const source = targets.get(path) ?? path
  const references: string[] = []
  const replacements = []
  let originals: Map<number,string> | undefined
  for (const link of parseMarkdown(text, path).links) {
    if (incoming(link.path) || !existing.has(link.path)) continue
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
  if (entry.dir || incoming(entry.path)) return false
  if (within(entry.path,'.space/views')) return viewMetadata(entry.path)
  return csvPath(entry.path) || referenceHandlers.some(h => h.accepts(entry.path)) || allowed(entry.path) && isNote(entry.path)
}

function readForLinks(store:Store, entry:Entry, moving = false) {
  if (!moving && csvPath(entry.path)) {
    if (entry.rev === 'unreadable') return
    const {size,data} = store.readPreview(entry.path,entry.rev,csvLimit)
    if (size <= csvLimit) return data
    return
  }
  if (!entry.dir && isNote(entry.path)) {
    const message = 'Cannot verify links in ' + entry.path
    try { return store.readPreview(entry.path,entry.rev,gitOutputLimit,message).data }
    catch { throw Error(message) }
  }
  return store.read(entry.path)
}

function skipSource(path:string,data:Edit['data']) {
  const csv = csvPath(path)
  return (csv || /\.view\.md$/i.test(path) || viewMetadata(path)) &&
    Buffer.isBuffer(data) && (csv && data.length > csvLimit || !isUtf8(data) || data.includes(0))
}

function readText(data: Edit['data'], path: string) {
  if (!Buffer.isBuffer(data) || !isUtf8(data) || data.includes(0)) throw Error('Cannot read Markdown: ' + path)
  return data.toString()
}

export function references(store: Store, targets: Set<string>, outside = true) {
  const tree = store.tree(true), existing = new Map(tree.map(e => [e.path,e])), incoming: string[] = []
  for (const entry of tree) {
    const {path} = entry
    if (!sourceFile(entry) || outside && targets.has(path)) continue
    const data = readForLinks(store,entry)
    if (data === undefined || skipSource(path,data)) continue
    const text = readText(data, path)
    const result = rewrite(path, text, new Map(), existing)
    if (result.references.some(ref => targets.has(ref))) incoming.push(path)
  }
  return incoming
}

export function planMove(store: Store, from: string, to: string, text?: string, base?: string,
  versions?: MoveVersions) {
  checkPermanent(from)
  checkPermanent(to)
  const tree = store.tree(true)
  const root = tree.find(e => e.path === from)
  if (!root || base && (root.rev !== base || root.dir !== (base === 'dir'))) throw Error('Stale revision for ' + from)
  if (within(to,from)) throw Error('Cannot move an item into itself')
  checkName(tree,to,from)
  if (!root.dir && (isNote(from) !== isNote(to) || /\.view\.md$/i.test(from) !== /\.view\.md$/i.test(to)))
    throw Error('Invalid name: keep the file type')
  const entries = [root, ...tree.filter(e => e.path.startsWith(from + '/'))]
  const existing = new Map(tree.map(e => [e.path,e]))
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
  store.checkMove(moves)

  const edits: Edit[] = []
  for (const entry of tree) {
    const { path } = entry
    const target = targets.get(path)
    if (!target && !sourceFile(entry)) continue
    let data = readForLinks(store,entry,!!target)
    if (data === undefined) continue
    if (data === null || rev(data) !== entry.rev) throw Error('Stale revision for ' + path)
    if (sourceFile(entry) && !skipSource(path,data)) {
      let body = path === from && text !== undefined ? text : readText(data, path)
      if (target && isNote(path) && stem(path) !== stem(target) && !personalGuidance(path) && !personalGuidance(target)) {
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
  if (Object.keys(workspaceSettings(store).icons).some(path => targets.has(path))) {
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

// A CSV edit must always use the complete original. A text preview can
// contain only its prefix and cannot provide a base for a replacement.
export function readCsvSource(store: Store, path: string) {
  const data = store.read(path,csvLimit + 1)
  if (data === null) return null
  if (Buffer.isBuffer(data) && data.length > csvLimit) throw Error('Expected a CSV file up to 1 MiB')
  if (!Buffer.isBuffer(data) || !isUtf8(data) || data.includes(0)) throw Error('Expected a UTF-8 CSV file')
  return data
}

export function planSave(store: Store, path: string, base: string, text: string) {
  checkPermanent(path)
  const csv = csvPath(path)
  if ((!isNote(path) && !csv) || text.includes('\0') || !text.isWellFormed())
    throw Error('Expected a Markdown note or ordinary UTF-8 CSV file')
  if (csv && Buffer.byteLength(text) > csvLimit) throw Error('Expected a CSV file up to 1 MiB')
  const live = csv ? readCsvSource(store,path) : store.read(path)
  if (rev(live) !== base) throw Error('Stale revision for ' + path)
  if (live === null) checkName(store.tree(),path)
  else if (!csv) {
    const previous = firstHeading(readText(live,path))
    const current = firstHeading(text)
    if (!personalGuidance(path) && previous?.text === stem(path) && current && current.text !== previous.text) {
      const title = current.text
      if (!title || /[\\/]/.test(title)) throw Error('Invalid name: ' + title)
      const target = path.slice(0, -basename(path).length) + title + path.slice(-3)
      return planMove(store,path,target,text,base)
    }
  }
  return { edits: [{path,base,data:Buffer.from(text)}] }
}
