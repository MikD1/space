import type { FileChange } from '../shared/api.ts'
import { diffChars, diffLines } from 'diff'
import { isUtf8 } from 'node:buffer'
import { incoming } from '../shared/incoming.ts'
import type { Change, Edit, Move, Row } from '../shared/model.ts'
import { parseMarkdown } from '../shared/markdown.ts'
import { csvPath, csvRecords } from '../shared/csv.ts'
import { indexedNote } from '../shared/search.ts'
import { allowed, planMove, reverseSettings, settings, within } from './files.ts'
import { codeRoot, variants } from './views.ts'
import { viewPath } from '../shared/views.ts'
import { rev, type Store, type StoredEdit } from './store.ts'
import { readRecord } from './change-record.ts'
import type { CompletedAssignment } from './completion.ts'

type Content = Edit['data']
const equal = (a: Content, b: Content) => a === b || Buffer.isBuffer(a) && Buffer.isBuffer(b) && a.equals(b)
const readable = (b: Content) => Buffer.isBuffer(b) && isUtf8(b) && !b.includes(0)
const display = (b: Content) => b === null ? null : b === 'dir' ? '[Folder]' :
  readable(b) ? b.toString() : `[Binary file, ${b.length} bytes]`

// Invert just the changed spans. Require a unique location in both snapshots.
// Context around a small token may identify it even when the rest of the line changed.
export function patch(from: string, to: string, live: string): string | undefined {
  if (from === live) return to
  if (from === to) return live
  const lines = diffLines(from, to, {maxEditLength: 1024})
  if (lines && lines.some(p => p.removed) && lines.some(p => p.added)) {
    const changed = lines.filter(p => p.removed)
    if (changed.every(p => p.value.trim() && live.includes(p.value) &&
        live.indexOf(p.value) === live.lastIndexOf(p.value) && from.indexOf(p.value) === from.lastIndexOf(p.value)) &&
        from && live.indexOf(from) >= 0 && live.indexOf(from) === live.lastIndexOf(from)) {
      return live.replace(from, () => to)
    }
  }
  const delta = diffChars(from, to, {maxEditLength: 4096})
  const later = diffChars(from, live, {maxEditLength: 4096})
  if (!delta || !later) return
  const retained: {start:number, end:number, shift:number}[] = []
  let original = 0, current = 0
  for (const part of later) {
    if (!part.added && !part.removed)
      retained.push({start:original, end:original + part.value.length, shift:current - original})
    if (!part.added) original += part.value.length
    if (!part.removed) current += part.value.length
  }
  let offset = 0, end = 0, result = ''
  for (let i = 0; i < delta.length;) {
    const part = delta[i]
    if (!part.removed && !part.added) {
      offset += part.value.length
      i++
      continue
    }
    const before = delta[i - 1]?.value ?? ''
    let out = '', insert = ''
    while (i < delta.length && (delta[i].removed || delta[i].added)) {
      if (delta[i].removed) out += delta[i].value
      else insert += delta[i].value
      i++
    }
    const after = delta[i]?.value ?? ''
    let at = -1
    const unique = (s: string, needle: string) => needle && s.indexOf(needle) === s.lastIndexOf(needle) && s.includes(needle)
    if (out.trim().length >= 4 && unique(from, out) && unique(live, out)) at = live.indexOf(out)
    // An inserted passage that is now duplicated cannot be safely removed.
    else if (!insert && out.trim().length >= 4 && live.includes(out)) return
    else {
      const positions = new Set<number>()
      for (const n of [64, 32, 16, 8, 4, 2, 1]) {
        const left = before.slice(-n), right = after.slice(0, n)
        for (const [prefix, suffix] of [[left, right], [left, ''], ['', right]]) {
          const key = prefix + out + suffix
          if (!out && key.length < 3 || !prefix && !suffix) continue
          if (unique(from, key) && unique(live, key)) {
            const pos = live.indexOf(key) + prefix.length
            // A pure deletion needs an intact boundary or two anchors.
            if (!out && ((before && !prefix) || (after && !suffix))) continue
            positions.add(pos)
          }
        }
        if (positions.size) break
      }
      if (positions.size !== 1) return
      at = [...positions][0]
    }
    if (at < end || from.slice(offset, offset + out.length) !== out) return
    // A unique occurrence elsewhere cannot substitute for an overwritten span.
    if (!retained.some(r => r.start <= offset && r.end >= offset + out.length && offset + r.shift === at)) return
    result += live.slice(end, at) + insert
    end = at + out.length
    offset += out.length
  }
  return result + live.slice(end)
}

// A checkbox character alone cannot identify a task. Match the description,
// group and field being reversed. Never replace the other field.
function reverseTask(from: Content, to: Content, live: Content) {
  if (equal(from,live)) return to
  if (!Buffer.isBuffer(from) || !Buffer.isBuffer(to) || !Buffer.isBuffer(live) || !readable(live)) return
  const [a,b,c] = [from,to,live].map(buf => buf.toString())
  const [before,after,now] = [a,b,c].map(text => parseMarkdown(text).tasks)
  if (before.length !== after.length) return
  const index = before.findIndex((t,i) => t.done !== after[i].done || t.due !== after[i].due)
  if (index < 0) return
  const original = before[index], desired = after[index]
  const toggle = original.done !== desired.done
  const matches = now.filter(t => t.text === original.text && t.heading === original.heading &&
    (toggle ? t.done === original.done : t.due === original.due))
  if (matches.length !== 1) return
  const target = matches[0]
  if (before.filter(t => t.text === original.text && t.heading === original.heading).length > 1 &&
      (now.length !== before.length || now[index] !== target ||
        !now.every((task,i) => task.text === before[i].text && task.heading === before[i].heading))) return
  const start = toggle ? target.box : target.dateFrom
  const end = toggle ? target.box + 3 : target.dateTo
  const replacement = toggle ? b.slice(desired.box,desired.box+3) : b.slice(desired.dateFrom,desired.dateTo)
  return Buffer.from(c.slice(0,start) + replacement + c.slice(end))
}

// Character-level undo could turn a later price of 420 into 320 when
// reversing 32 -> 42. With later edits, require each affected record to
// remain unique and intact at the same position under the same header.
function reverseCsv(from: string, to: string, live: string) {
  try {
    const [before,desired,current] = [from,to,live].map(csvRecords)
    if (before.records.length !== desired.records.length ||
        [desired,current].some(file => file.bom !== before.bom || file.sep !== before.sep)) return
    const [a,b,c] = [before,desired,current].map(file => file.records.map(row => row.fields.join(file.sep)))
    if (a[0] !== b[0] || a[0] !== c[0]) return
    const changes = new Set<string>()
    for (let i=0;i<a.length;i++) {
      if (before.records[i].ending !== desired.records[i].ending) return
      if (a[i] === b[i]) continue
      if (a[i] !== c[i] || changes.has(a[i])) return
      changes.add(a[i])
    }
    if ([a,c].some(rows => rows.filter(row => changes.has(row)).length !== changes.size)) return
    const text = current.bom + current.records.map(({ending},i) =>
      (changes.has(c[i]) ? b[i] : c[i]) + ending).join('')
    // A blank single-field record can disappear after a later newline edit.
    if (csvRecords(text).records.length === c.length) return text
  } catch { /* Leave malformed or unsupported data untouched. */ }
}

function apply(from: Content, to: Content, live: Content, csv = false) {
  if (equal(from, live)) return to
  if (!readable(from) || !readable(to) || !readable(live)) return
  const value = (csv ? reverseCsv : patch)(String(from), String(to), String(live))
  return value === undefined ? undefined : Buffer.from(value)
}

const internal = /^\.space\/(?:pending|assignments|chats|tabs\.json)(?:\/|$)/

type Commit = {
  commit: string, time: string, files: string[], removed: string[], root: boolean,
  firstParent: boolean, record?: ReturnType<typeof readRecord>
}

// Traverse newly reachable commits, including assignments completed on merged
// branches. Only the first-parent chain contributes changes and undo events.
function commits(store: Store, head: string, stop: string): {log:Commit[], reset:boolean} {
  let next = head
  const result: Commit[] = []
  let pageSize = 1024
  for (let skip = 0;;) {
    let log: string
    try {
      // Raw messages keep the codec independent of Git's configurable trailer keys and comment syntax.
      log = store.git(['log', '--topo-order', '--diff-merges=first-parent', '--no-renames',
        '--format=%x00%H %aI (%P) %B', '--no-color', '--no-show-signature', '--no-notes', '--root',
        '--name-status', '-z', '--max-count=' + pageSize, '--skip=' + skip, head, ...(stop ? ['^' + stop] : [])]).toString()
    } catch (e) {
      // Large commits can exhaust the Git output buffer even on a short branch.
      if ((e as NodeJS.ErrnoException).code !== 'ENOBUFS' || pageSize === 1) throw e
      pageSize /= 2
      continue
    }
    if (!log) break
    const blocks = log.slice(1, -1).split('\0\0')
    for (const block of blocks) {
      const [header, ...changes] = block.replace('\0\n', '\0').split('\0')
      const [,commit,time,parents,message] = /^(\S+) (\S+) \(([^)]*)\) (.*)$/s.exec(header)!
      const firstParent = next === commit
      if (firstParent) next = parents.split(' ')[0]
      if (!parents && message === 'Space baseline\n') continue
      const files = changes.filter((_,i) => i % 2 === 1)
      const removed = files.filter((_,i) => changes[2*i] === 'D')
      const record = parents.includes(' ') ? undefined : readRecord(message, files, removed)
      if (firstParent || record?.completion)
        result.push({commit,time,files,removed,root:!parents,firstParent,record})
    }
    if (blocks.length < pageSize) break
    skip += blocks.length
  }
  // The cached tip may have been replaced or merged as a second parent.
  if (stop && next !== stop) return commits(store, head, '')
  return {log:result.reverse(), reset:!stop}
}

type Plan = { edits: StoredEdit[], moves?: Move[], kept?: boolean, implementation?:string, variants?:string[] }
export class History {
  store: Store
  private roots = new Set<string>()
  private tip = ''
  private records = new Map<string, Row>()
  private operations = new Map<string, Row>()
  private deletions = new Map<string, Set<string>>()
  private completed = new Map<string, CompletedAssignment>()
  constructor(store: Store) { this.store = store }

  private clear() {
    this.roots.clear()
    this.records.clear()
    this.operations.clear()
    this.deletions.clear()
    this.completed.clear()
    this.tip = ''
  }

  private refresh() {
    let head: string
    try { head = this.store.git(['rev-parse', '--verify', 'HEAD']).toString().trim() }
    catch { this.clear(); return }
    if (head === this.tip) return
    const {log,reset} = commits(this.store, head, this.tip)
    if (reset) this.clear()
    this.tip = ''
    const rows = this.records, ops = this.operations
    for (const {commit,time,files,removed,root,firstParent,record} of log) {
      // A repeated message must not replace the identity of an earlier action.
      let change: Change | undefined = record?.change
      if (change?.paths.some(incoming) || change?.moves?.some(move => incoming(move.from) || incoming(move.to)))
        change = undefined
      if (change && (rows.has(change.id) || ops.has(change.op))) change = undefined
      if (change && record?.completion) this.completed.set(record.completion.id, record.completion)
      if (!firstParent) continue
      if (root) this.roots.add(commit)
      if (!change) {
        const paths = files.filter(path => path && !internal.test(path) && !incoming(path))
        if (!paths.length) continue
        change = {id: commit, op: commit, hash: commit, action:'external', origin:'External', paths, time}
        // An external update lacks a Space receipt. Derive affected variants
        // from that exact tree, even if a later commit changed their settings.
        const ids = new Set(paths.map(p => /^\.space\/views\/([^/]+)\//.exec(p)?.[1]).filter(Boolean))
        if (ids.size) {
          const files = this.store.git(['ls-tree','--name-only','-rz',commit]).toString().split('\0')
          change.variants = files.filter(p => {
            if (!viewPath(p) || !allowed(p)) return false
            const text = this.store.git(['cat-file','blob',commit + ':' + p]).toString()
            return text.split(/\r?\n/).some(line => line.startsWith('- View: ') && ids.has(line.slice(8)))
          })
        }
      }
      const row: Row = {...change, commit, state:'Applied'}
      const moved = new Set(row.moves?.map(m => m.from))
      const gone = [...removed, ...(row.dirsBefore ?? []).filter(p => !row.dirsAfter?.includes(p))]
        .filter(p => !moved.has(p))
      if (gone.length) this.deletions.set(commit, new Set(gone))
      if (row.moves?.length) {
        const map = new Map(row.moves.map(m => [m.from,m.to]))
        for (const prior of [...rows.values(), row]) {
          if (prior.inverse || prior.hidden) continue
          const targets = prior.currentPaths ?? prior.paths
          if (targets.some(p => map.has(p))) prior.currentPaths = targets.map(p => map.get(p) ?? p)
        }
      }
      const original = row.inverse && rows.get(row.inverse)
      if (original) {
        original.state = row.kept ? 'Kept' : row.action === 'undo' ? 'Undone' : 'Applied'
        original.redoGroup = original.state === 'Undone' ? row.group : undefined
      }
      rows.set(row.id, row)
      ops.set(row.op, row)
    }
    for (const row of ops.values()) {
      const target = row.inverse && rows.get(row.inverse)
      if (target) row.state = target.state
    }
    this.tip = head
  }

  completions() {
    this.refresh()
    return [...this.completed.values()]
  }

  rows(includeAgentReversals = false) {
    this.refresh()
    return [...this.records.values()].reverse().filter(row =>
      !row.hidden && (!row.inverse || includeAgentReversals && row.assignment))
  }

  moveEvents() {
    this.refresh()
    return [...this.records.values()].flatMap(r => r.moves?.length ? [{id:r.id,moves:r.moves}] : [])
  }

  findOp(op: string) { this.refresh(); return this.operations.get(op) }

  members(assignment: string, redo: boolean) {
    const all = this.rows().filter(row => row.assignment === assignment)
    if (!redo) return all.filter(row => row.state === 'Applied').map(row => row.id)
    const groups = [...this.records.values()].reverse()
    const last = groups.find(r => r.group && r.action === 'undo' && all.some(t => t.id === r.inverse))
    return last ? all.reverse().filter(row => row.redoGroup === last.group).map(row => row.id) : []
  }

  private get(id: string) {
    this.refresh()
    const row = this.records.get(id)
    if (!row || row.hidden || row.inverse) throw new Error('Change unavailable')
    return row
  }

  private version(row: Row, path: string, prior: boolean): Content {
    if (prior && this.roots.has(row.commit)) return null
    if ((prior ? row.dirsBefore : row.dirsAfter)?.includes(path)) return 'dir'
    const ref = row.commit + (prior ? '^' : '') + ':' + path
    try { return this.store.git(['cat-file', 'blob', ref]) }
    catch {
      if (this.store.git(['ls-tree', '-z', row.commit + (prior ? '^' : ''), '--', path]).length)
        throw new Error('Cannot recover file version')
      return null
    }
  }

  private blobVersion(row:Row, path:string, prior:boolean) {
    if (prior && this.roots.has(row.commit)) return
    const tree = row.commit + (prior ? '^' : '')
    const entry = this.store.git(['ls-tree','-lz',tree,'--',path]).toString()
    if (!entry) return
    const match = /^(100(?:644|755)) blob ([a-f0-9]{40,64}) +(\d+)\t/.exec(entry)
    if (!match) throw Error('Cannot recover file version')
    return {mode:match[1],blob:match[2],size:Number(match[3])}
  }

  detail(id: string): FileChange[] {
    this.refresh()
    const row = this.records.get(id)
    if (!row || row.hidden || row.inverse && !row.assignment) throw Error('Change unavailable')
    return row.paths.map(path => {
      if (!row.dirsBefore?.includes(path) && !row.dirsAfter?.includes(path)) {
        const before = this.blobVersion(row,path,true), after = this.blobVersion(row,path,false)
        if (Math.max(before?.size ?? 0, after?.size ?? 0) > 16*1024*1024)
          return {path,before:before ? '[File, ' + before.size + ' bytes]' : null,
            after:after ? '[File, ' + after.size + ' bytes]' : null,restoreUnavailable:'Use Undo or Redo for large files.'}
      }
      const before = this.version(row,path,true), after = this.version(row,path,false)
      const file = {path, before:display(before), after:display(after)}
      if (indexedNote(path) && !row.inverse) {
        if ([before,after].some(data => data !== null && !readable(data)))
          return {...file, restoreUnavailable:'Only text notes can be restored.'}
        try { this.checkIdentity(row,path,true) }
        catch { return {...file, restoreUnavailable:'This note was deleted or replaced. You can still copy its text.'} }
      }
      return file
    })
  }

  // A reused name does not transfer the previous file's history to a new file.
  private checkIdentity(row: Row, path: string, restore = false) {
    let found = false
    for (const event of this.records.values()) {
      // The selected text can come from the parent of a move or deletion.
      if (event === row) { found = true; if (!restore) continue }
      if (!found) continue
      const deletion = this.deletions.get(event.commit)?.has(path)
      // Inverse records mirror the original's state. An undo that deleted a
      // created file remains effective until that creation is applied again.
      const reversed = event.action === 'undo' ? event.state === 'Applied' : event.state === 'Undone'
      if (deletion && (restore || event.inverse !== row.id) && !reversed)
        throw Error('A different file may occupy the deleted path: ' + path)
      const next = event.moves?.find(move => move.from === path)
      if (next) {
        path = next.to
        if (restore && !indexedNote(path)) throw Error('Cannot follow this note across moves.')
      }
    }
    return path
  }

  restore({id,source,side,path,base}: {
    id:string, source:string, side:'before'|'after', path:string, base:string
  }): Plan {
    const row = this.get(id)
    if (!indexedNote(source) || !indexedNote(path) || !row.paths.includes(source))
      throw Error('Choose a Markdown note from this change.')
    if (this.checkIdentity(row,source,true) !== path)
      throw Error('The note moved. Review the current file before restoring.')
    const live = this.store.read(path)
    if (rev(live) !== base) throw Error('The note changed. Compare with current again before restoring.')
    if (!readable(live)) throw Error('The current note is missing or unreadable.')
    const data = this.version(row,source,side === 'before')
    if (!readable(data)) throw Error('This note version is unavailable.')
    if (equal(live,data)) throw Error('This version already matches the current note.')
    // A historical heading belongs to the text. Do not replay an old rename or its link repairs.
    return {edits:[{path,base,data}]}
  }

  inverse(id: string, redo: boolean): Plan {
    const row = this.get(id)
    if (row.state !== (redo ? 'Undone' : 'Applied')) throw new Error('Change state has changed')
    const edits: StoredEdit[] = []
    const moves = row.moves?.map(({from, to}) => redo ? {from, to} : {from:to, to:from})
    const paths = new Set(row.paths)
    const add = (path: string, live: Content, data: Content) => edits.push({path, base:rev(live), data})
    const kept = {edits:[], kept:true}
    if (moves?.length) {
      for (const pair of row.moves!) this.checkIdentity(row, pair.to)
      const {from,to} = moves[0]
      const current = row.currentPaths?.[row.paths.indexOf(from)]
      if (current && current !== from) throw new Error('Move target has moved again: ' + current)
      if (this.store.revision(to) !== 'absent') throw new Error('Name already taken: ' + to)
      const base = this.store.revision(from)
      if (base === 'absent') return kept
      // Re-scan current sources. This also repairs links added since the move.
      // An H1-driven rename may include prose from the same save.
      let text: string | undefined
      if (['editText','patch'].includes(row.action) && base !== 'dir') {
        const live = this.store.read(from)
        const result = apply(this.version(row,from,redo), this.version(row,to,!redo), live)
        if (!Buffer.isBuffer(result) || rev(live) !== base) return kept
        text = result.toString()
      }
      // The most recent reversal also contains the original spelling of CSV
      // links added since the first move. Redo must restore those cells too.
      const events = [...this.records.values()]
      const lastMove = events.findLast(r => r.inverse === id && r.moves?.length)
      const plan = planMove(this.store, from, to, text, undefined, (source,target) => {
        const event = csvPath(source) && lastMove ? lastMove : row
        const forward = event === row && redo
        let currentPath = source, previousPath = target
        if (csvPath(source)) {
          // A separate rename, including a parent folder move, can change the
          // table's path without changing which cells belonged to this move.
          for (let i=events.length-1;events[i] !== event;i--) {
            const move = events[i].moves?.find(m => m.to === currentPath)
            if (move) currentPath = move.from
          }
          if (!csvPath(currentPath)) return
          try { if (this.checkIdentity(event,currentPath) !== source) return }
          catch { return } // A new table at a reused path has no original cells.
          previousPath = event.moves?.find(m => m.to === currentPath)?.from ?? currentPath
          if (!csvPath(previousPath)) return
        }
        const previous = this.version(event,previousPath,!forward), changed = this.version(event,currentPath,forward)
        return Buffer.isBuffer(previous) && Buffer.isBuffer(changed)
          ? {previous:previous.toString(), current:changed.toString(), previousPath,currentPath} : undefined
      })
      if (plan.edits.find(e => e.path === from)?.base !== base) throw Error('Move source changed')
      return plan
    }
    if (row.action === 'saveCustom' && row.implementation) {
      const dir = codeRoot(row.implementation)
      const code = row.paths.filter(p => within(p,dir))
      // If the first variant is undone while the implementation is shared,
      // only remove that variant. A redo must not overwrite code retained by undo.
      const lastUndo = [...this.records.values()].findLast(r => r.inverse === row.id && r.action === 'undo')
      const own = (row.currentPaths ?? row.paths).find(viewPath)
      const preserve = code.length && (redo
        ? lastUndo && !lastUndo.paths.some(p => within(p,dir))
        : variants(this.store,row.implementation).some(p => p !== own) ||
          code.some(p => !equal(this.version(row,p,false),this.store.read(p))))
      if (preserve) for (const path of code) paths.delete(path)
    }
    for (const path of paths) {
      const current = row.currentPaths?.[row.paths.indexOf(path)] ?? path
      if (incoming(path) || incoming(current)) throw Error('Incoming files have no workspace history.')
      if (row.action === 'create' || row.action === 'replace') {
        // A whole-file save can be reversed only at the exact committed
        // version. Never try to merge a later edit into a binary or a report.
        const before = this.blobVersion(row,path,true), after = this.blobVersion(row,path,false)
        if (row.paths.length !== 1 || !row.savedRev || !after ||
            (row.action === 'create' ? before || after.mode !== '100644' : before?.mode !== after.mode))
          throw Error('Invalid saved file record')
        if (current !== path && this.store.revision(path) !== 'absent') return kept
        try { if (this.checkIdentity(row,path) !== current) return kept }
        catch { return kept }
        const from = redo ? before : after, to = redo ? after : before
        const base = this.store.matchesVersion(current,from ? from.mode + ' ' + from.blob : 'absent')
        if (!base || !redo && base !== row.savedRev) return kept
        edits.push({path:current,base,data:to ? {blob:to.blob} : null,wholeFile:true})
        continue
      }
      const from = this.version(row, path, redo), to = this.version(row, path, !redo)
      if (current !== path && this.store.read(path) !== null) throw Error('Original path has been reused: ' + path)
      if (from !== null) this.checkIdentity(row,path)
      const live = this.store.read(current)
      if (path === settings && !equal(from,live)) {
        const merged = reverseSettings(from,to,live,row.action)
        if (merged === undefined) return kept
        add(current,live,merged)
        continue
      }
      if (from === null && live !== null) throw new Error('Name already taken: ' + current)
      const value = row.action === 'task' ? reverseTask(from,to,live) : apply(from,to,live,csvPath(path) || csvPath(current))
      if (value === undefined) return kept
      add(current, live, value)
    }
    const removed = new Set(edits.filter(e => e.data === null).map(e => e.path))
    const emptyAfter = (path:string) => this.store.canRemoveFolder(path,child => removed.has(child))
    // Preserve later additions before asking to remove an explicit folder.
    for (const edit of edits)
      if (edit.base === rev('dir') && edit.data === null && !emptyAfter(edit.path)) return kept
    // A nested create also owns parents that did not previously exist.
    // Leave them in place if someone has since added another child.
    if (!redo) {
      // A folder may have been moved or recreated under the same name.
      // Redo owns only the parents it had to create on that application.
      const events = [...this.records.values()]
      const applied = events.findLast(e => e.inverse === id && e.action === 'redo') ?? row
      const implicit = applied.dirsAfter?.filter(dir => !applied.paths.includes(dir)) ?? []
      for (const dir of implicit.sort((a,b) => b.length - a.length)) {
        const owner = events.findLast(e => e.dirsBefore?.includes(dir) || e.dirsAfter?.includes(dir))
        if (owner !== applied || ![...removed].some(path => path.startsWith(dir + '/'))) continue
        if (this.store.read(dir) === 'dir' && emptyAfter(dir)) {
          add(dir, 'dir', null)
          removed.add(dir)
        }
      }
    }
    if (['updateSource','patch'].includes(row.action) && row.implementation)
      return {edits, implementation:row.implementation, variants:variants(this.store,row.implementation)}
    return {edits, moves}
  }
}
