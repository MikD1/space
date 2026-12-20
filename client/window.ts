import { Link } from './link.ts'
import type { Command, Note, Result, Snapshot } from '../shared/api.ts'
import type { Entry, Move, Row } from '../shared/model.ts'
import { pendingHeading } from './editor.tsx'

export const narrow = () => matchMedia('(max-width: 800px)').matches
export const notePath = (path: string) => /\.md$/i.test(path) && !/\.view\.md$/i.test(path)
export const title = (path: string) => path === ':history' ? 'Change history' :
  path === ':tasks' ? 'Tasks' : path.split('/').at(-1)!.replace(/\.md$/i, '')
export const regular = (entry: Entry) => entry.path.split('/')[0] !== '.space'
export const parent = (path: string) => path.split('/').slice(0, -1).join('/')
export const join = (dir: string, name: string) => dir ? dir + '/' + name : name
export type Draft = Note & {
  saved: string, conflict?: Note | null, headingPending?: boolean
  pending?: {op: string, text: string}
}
export type Page = {
  path: string, id: string, edit: boolean, scroll: number, selection?: [number, number],
  settings?: Record<string, unknown>
}
export type Tab = {id: string, stack: Page[], index: number}
const location = (path: string, edit = false, selection?: [number, number]): Page =>
  ({id: crypto.randomUUID(), path, edit, selection, scroll: 0})
const tab = (page: Page): Tab => ({id: crypto.randomUUID(), stack: [page], index: 0})
const current = (t: Tab) => t.stack[t.index]
const changed = (draft: Draft) => draft.text !== draft.saved
const buffer = (disk: Note): Draft => ({...disk, saved: disk.text})
type Panel = 'files' | 'chat'
type Confirmation = Extract<Result, {token: string}> & {answer: (allow: boolean) => void}

export class SpaceWindow {
  link = new Link()
  data: Snapshot = {tree: [], history: [], warning: '', tabs: {targets: [], active: -1}, icons: {}, moveEvents: []}
  files = !narrow()
  filesWidth = 0
  chat = false
  chatWidth = 0
  space = false
  expanded = new Set<string>()
  dialog?: 'open' | 'conflict'
  creating?: {kind: 'folder' | 'note' | 'rename', dir: string, entry?: Entry}
  confirmation?: Confirmation
  tabs: Tab[] = []
  active = -1
  drafts = new Map<string, Draft>()
  toast?: Row
  error = ''
  busy = false
  private listeners = new Set<() => void>()
  private version = 0
  private restored = false
  private seen = new Set<string>()
  private timer?: ReturnType<typeof setTimeout>
  private work = Promise.resolve()
  private pending = 0
  private storage = Promise.resolve()
  private persisted = ''

  constructor() {
    this.link.changed = this.changed
    this.link.reconcile = data => this.reconcile(data)
    this.link.command = message => this.command(message)
  }

  get tab() { return this.tabs[this.active] }
  get page() { return this.tab ? current(this.tab) : undefined }
  get draft() { return this.page && this.drafts.get(this.page.path) }
  get dirty() { return Array.from(this.drafts.values()).some(changed) }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  snapshot = () => this.version

  changed = () => {
    this.version++
    this.link.publish({
      tabs: this.tabs.map(t => {
        const {path, edit, selection, settings} = current(t)
        return {id: t.id, path, edit, selection, settings, rev: this.drafts.get(path)?.rev}
      }),
      active: this.active, files: this.files, chat: this.chat, space: this.space,
      filesWidth: this.filesWidth, chatWidth: this.chatWidth, dirty: this.dirty
    })
    for (const listener of this.listeners) listener()
  }

  // Blur and the click that caused it can both require saving. Queue both
  // actions and recheck the draft after the first acknowledgment.
  run(work: () => Promise<void>) {
    this.pending++
    this.busy = true
    this.changed()
    this.work = this.work.then(async () => {
      this.error = ''
      try { await work() }
      catch (e) { this.error = e instanceof Error ? e.message : String(e) }
      finally {
        this.busy = --this.pending > 0
        this.changed()
        if (!this.busy && this.link.connected) void this.link.refresh()
      }
    })
  }

  private async command(command: Command) {
    if (this.dialog || this.confirmation || this.creating || this.busy) throw new Error('Window busy')
    const {action, args} = command
    switch (action) {
      case 'open': return this.open(args.path, args.newTab, undefined, false, args.background)
      case 'chat': case 'files': return this.panel(action, args.show)
      case 'space': this.space = args.show; this.changed(); return
      case 'setWidth': return this.resize(args.panel, args.width)
      case 'activate': return this.activate(args.id)
      case 'close': return this.close(args.id)
      case 'reorder': return this.reorder(args.id, args.before)
      case 'history': return this.open(':history')
      case 'back': case 'forward': return this.go(action === 'back' ? -1 : 1)
      case 'edit': case 'read': return this.mode(action === 'edit')
      default: throw Error('Unsupported window action')
    }
  }

  panel(name: Panel, show: boolean) {
    this[name] = show
    if (show && narrow()) this[name === 'files' ? 'chat' : 'files'] = false
    this.changed()
  }

  resize(panel: Panel, width: number) {
    const other = panel === 'files' ? 'chat' : 'files'
    const limit = innerWidth - 300 - (this[other] ? this[other + 'Width' as 'filesWidth' | 'chatWidth'] || 300 : 0)
    const key = panel === 'files' ? 'filesWidth' : 'chatWidth'
    this[key] = width === 0 ? 0 : Math.max(panel === 'files' ? 180 : 240, Math.min(limit, width))
    this.changed()
  }

  private async reconcile(data: Snapshot) {
    if (!this.restored) {
      this.data = data
      data.moveEvents.forEach(event => this.seen.add(event.id))
      const {targets, active} = data.tabs
      for (let i = 0; i < targets.length; i++) {
        const target = targets[i]
        const path = target === 'history' ? ':history' : target
        if (path !== ':history' && !data.tree.some(e => !e.dir && e.path === path && notePath(path))) continue
        try { await this.load(path) } catch { continue }
        if (i >= active && this.active < 0) this.active = this.tabs.length
        this.tabs.push(tab(location(path)))
      }
      if (this.active < 0) this.active = this.tabs.length - 1
      this.restored = true
      this.persisted = JSON.stringify(this.targets())
      return
    }
    if (this.busy) return
    this.data = data
    for (const event of data.moveEvents) this.follow(event.id, event.moves)
    const files = new Map(data.tree.map(e => [e.path, e]))
    for (const [path, draft] of this.drafts) {
      const file = files.get(path)
      if (file?.rev === draft.rev) {
        draft.conflict = undefined
        continue
      }
      let disk: Note | null
      try { disk = file ? await this.link.call<Note>('read', { path }) : null }
      catch (e) { this.error = String(e); draft.conflict = null; continue }
      if (this.busy) return
      const {pending} = draft
      if (disk && pending && pending.text === disk.text && data.history.some(r => r.op === pending.op)) {
        draft.rev = disk.rev
        draft.saved = disk.text
        draft.pending = undefined
        draft.conflict = undefined
      } else if (changed(draft) && disk?.text !== draft.text) {
        draft.conflict = disk
      } else if (disk) Object.assign(draft, buffer(disk), {conflict: undefined, pending: undefined})
      else {
        this.drafts.delete(path)
        this.remove(path)
      }
    }
    if (this.link.connected) await this.persist()
  }

  private follow(id: string, moves?: Move[]) {
    if (!moves?.length || this.seen.has(id)) return
    this.seen.add(id)
    const moved = (path: string) => {
      const match = moves.find(m => path === m.from || path.startsWith(m.from + '/'))
      return match ? match.to + path.slice(match.from.length) : path
    }
    for (const t of this.tabs) for (const page of t.stack) page.path = moved(page.path)
    this.expanded = new Set([...this.expanded].map(moved))
    const drafts = new Map<string, Draft>()
    for (const draft of this.drafts.values()) {
      draft.path = moved(draft.path)
      // A replacement may arrive while the editor is disconnected. Keep
      // the unsaved draft so reconciliation can compare it with the new file.
      const prior = drafts.get(draft.path)
      if (!prior || !changed(prior)) drafts.set(draft.path, draft)
    }
    this.drafts = drafts
  }

  private remove(path: string) {
    const active = this.tab
    for (const tab of this.tabs) {
      const before = tab.stack.slice(0, tab.index).filter(p => p.path !== path)
      tab.stack = tab.stack.filter(p => p.path !== path)
      tab.index = Math.min(before.length, tab.stack.length - 1)
    }
    this.tabs = this.tabs.filter(t => t.stack.length)
    this.active = this.tabs.includes(active) ? this.tabs.indexOf(active) : Math.min(this.active, this.tabs.length - 1)
  }

  private targets() {
    return {targets: this.tabs.map(t => current(t).path.replace(/^:/, '')), active: this.active}
  }

  private persist() {
    this.storage = this.storage.then(async () => {
      const tabs = this.targets()
      const key = JSON.stringify(tabs)
      if (key === this.persisted || !this.link.connected) return
      await this.link.call('saveTabs', tabs)
      this.persisted = key
    }).catch(e => { this.error = 'Could not save tabs. ' + e.message })
    return this.storage
  }

  private async load(path: string) {
    if (path.startsWith(':')) return
    if (!notePath(path)) throw Error('Choose a Markdown note.')
    if (!this.drafts.has(path)) this.drafts.set(path, buffer(await this.link.call<Note>('read', {path})))
  }

  async open(path: string, newTab = false, selection?: [number, number], edit = false, background = false) {
    if (!background) await this.save()
    await this.load(path)
    const page = location(path, edit, selection)
    if (!this.tab || newTab || background) {
      this.tabs.push(tab(page))
      if (!background || this.active < 0) this.active = this.tabs.length - 1
    } else {
      this.tab.stack.splice(++this.tab.index, Infinity, page)
    }
    this.dialog = undefined
    if (narrow() && !background) this.files = this.chat = false
    await this.persist()
    this.changed()
  }

  async go(delta: number) {
    await this.save()
    if (!this.tab?.stack[this.tab.index + delta]) throw Error('No more pages.')
    this.tab.index += delta
    await this.persist()
    this.changed()
  }

  async mode(edit: boolean) {
    if (!this.draft || !this.page) throw Error('Open a note first.')
    if (!edit) await this.save()
    this.page.edit = edit
    this.changed()
  }

  async activate(id: string) {
    await this.save()
    const index = this.tabs.findIndex(t => t.id === id)
    if (index < 0) throw Error('Tab unavailable.')
    this.active = index
    await this.persist()
    this.changed()
  }

  async close(id: string) {
    const index = this.tabs.findIndex(t => t.id === id)
    if (index < 0) throw Error('Tab unavailable.')
    if (index === this.active || current(this.tabs[index]).path === this.page?.path) await this.save()
    this.tabs.splice(index, 1)
    if (index < this.active || this.active === this.tabs.length) this.active--
    await this.persist()
    this.changed()
  }

  async reorder(id: string, before?: string) {
    if (id === before) return
    const active = this.tab
    const from = this.tabs.find(t => t.id === id)
    const target = this.tabs.find(t => t.id === before)
    if (!from || (before && !target)) throw Error('Tab unavailable.')
    this.tabs = this.tabs.filter(t => t !== from)
    this.tabs.splice(target ? this.tabs.indexOf(target) : this.tabs.length, 0, from)
    this.active = this.tabs.indexOf(active)
    await this.persist()
    this.changed()
  }

  async mutate(action: string, args: object, op = crypto.randomUUID() as string): Promise<Row | undefined> {
    let result = await this.link.call<Result>(action, args, op)
    while ('token' in result) {
      const preview = result
      const accepted = await new Promise<boolean>(answer => {
        this.confirmation = {...preview, answer}
        this.changed()
      })
      this.confirmation = undefined
      if (!accepted) return
      result = await this.link.call<Result>('confirm', { token: result.token })
    }
    const row = result.change
    this.follow(row.id, row.moves)
    this.toast = row
    this.changed()
    return row
  }

  edit(text: string) {
    const draft = this.draft
    if (!draft) return
    draft.text = text
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      if (this.draft === draft && changed(draft) && this.link.connected) this.run(() => this.save(true))
    }, 750)
    this.changed()
  }

  async save(automatic = false) {
    clearTimeout(this.timer)
    const file = this.draft
    if (!file || !changed(file)) return
    if (file.conflict !== undefined) throw Error('The file changed on disk. Compare before saving.')
    const heading = pendingHeading(file, this.data.tree)
    const pending = automatic && file.headingPending
    if (!automatic) {
      file.headingPending = false
      if (heading?.error) {
        file.text = heading.restored
        this.error = heading.error
      }
    }
    const text = pending && heading ? heading.restored : file.text
    if (text === file.saved) return
    const {path, rev} = file
    const op = crypto.randomUUID()
    file.pending = {op, text}
    const row = await this.mutate('save', {path, text, base: rev}, op)
    if (!row) return
    const disk = await this.link.call<Note>('read', {path: file.path})
    if (disk.text !== text) {
      const versions = await this.link.call<{path:string, after:string}[]>('detail', {id: row.id})
      if (versions.find(v => v.path === file.path)?.after !== disk.text || file.text !== text) {
        file.conflict = disk
        throw Error('The file changed on disk after saving.')
      }
      file.text = disk.text
    }
    file.pending = undefined
    file.saved = disk.text
    file.rev = disk.rev
    if (row.moves?.length) await this.persist()
    if (!automatic && changed(file)) await this.save()
    this.changed()
  }

  reverse(row: Row) {
    this.run(async () => {
      await this.save()
      await this.mutate(row.state === 'Undone' ? 'redo' : 'undo', {id: row.id})
    })
  }
}
