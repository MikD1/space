import { z } from 'zod'
import { Link } from './link.ts'
import { Agent, attention, type Overlay } from './agent.ts'
import type { Command, DraftWrite, FilePreviewData, Note, Result, Snapshot } from '../shared/api.ts'
import { csvPath } from '../shared/csv.ts'
import { incoming } from '../shared/incoming.ts'
import type { Entry, Move, Row } from '../shared/model.ts'
import { markdownPath, tabFilePath, tabFileTarget } from '../shared/tabs.ts'
import { viewPath, type CustomView } from '../shared/views.ts'
import { ordinaryNote, type ViewState } from '../shared/bridge.ts'
import type { TaskEdit } from '../shared/markdown.ts'
import { pendingHeading } from './editor.tsx'

export const filesOverlay = matchMedia('(max-width: 989px)')
export const chatOverlay = matchMedia('(max-width: 770px)')
export const notePath = (path: string) => markdownPath(path) && !viewPath(path)
export { viewPath }
const viewPrefix = ':view:'
export const catalogID = (page:Page) => page.kind === 'view' ? page.path.slice(viewPrefix.length) : undefined
export function pageTitle(page:Page) {
  if (page.kind === 'blank') return 'New tab'
  if (page.kind === 'history') return 'Change history'
  const id = catalogID(page)
  return id ? page.custom?.name ?? id : title(page.path)
}
export function title(path: string) {
  const name = path.split('/').at(-1)!
  return markdownPath(path) ? name.replace(/(?:\.view)?\.md$/i, '') : name
}
export const regular = (entry: Entry) => entry.path.split('/')[0] !== '.space'
export const parent = (path: string) => path.split('/').slice(0, -1).join('/')
export const join = (dir: string, name: string) => dir ? dir + '/' + name : name
export type Draft = Note & {
  saved: string, conflict?: Note | null, headingPending?: boolean
  csv?: {undo:string[], redo:string[], group?:object, savedFrom?:string}
  pending?: {op: string, text: string, path: string, base: string}
  version?: string
  failure?: {message: string, history: boolean}
}
class DraftError extends Error {}
export type Page = {
  kind: 'file' | 'blank' | 'view' | 'history'
  path: string, id: string, edit: boolean, scroll: number, selection?: [number, number],
  scrollLeft?: number
  csvMatch?: {row:number,column:number,rev:string}
  actualSize?: boolean
  pdfPage?: number // Initial page. Zero marks a malformed citation.
  settings?: Record<string, unknown>
  custom?: CustomView
  live?: ViewState
  instance?: string
  catalogRevision?:string
  movedSource?:string
  viewRevision?: string
  viewError?: string
  reveal?: 'search' | 'passage'
  focusReader?: boolean
  opened?: {path:string, selection?:[number,number]}
}
export type Tab = {id: string, stack: Page[], index: number}
const location = (path: string, kind: Page['kind'], edit = false, selection?: [number, number]): Page =>
  ({id: crypto.randomUUID(), path, kind, edit, selection, scroll: 0})
const tab = (page: Page): Tab => ({id: crypto.randomUUID(), stack: [page], index: 0})
const current = (t: Tab) => t.stack[t.index]
const changed = (draft: Draft) => draft.text !== draft.saved
const buffer = (disk: Note): Draft => ({
  ...disk, saved: disk.text, csv:csvPath(disk.path) ? {undo:[],redo:[]} : undefined
})
const panel = z.enum(['files','chat'])
type Panel = z.infer<typeof panel>
// Extreme flex bases can overflow layout arithmetic before a panel shrinks.
const panelWidth = z.number().min(0).max(65535)
const panelSettings = z.object({
  files: z.boolean(), chat: z.boolean(),
  filesWidth: panelWidth, chatWidth: panelWidth,
  overlay: panel.nullable(), priority: panel.nullable()
}).partial()
type Panels = z.infer<typeof panelSettings>

function readPanels(key: string): Panels {
  try {
    const saved = localStorage.getItem(key)
    if (saved) return panelSettings.parse(JSON.parse(saved))
  } catch { /* Corrupt or unavailable browser storage. */ }
  return {}
}

type Destination = Extract<Command,{action:'open'}>['args'] & {
  kind?: 'file' | 'view' | 'history'
  csvMatch?: Page['csvMatch']
  edit?: boolean, searchMatch?: boolean, settings?: CustomView['settings'], scope?: string
}
type Confirmation = Extract<Result, {token: string}> & {answer: (allow: boolean) => void}

export class SpaceWindow {
  link = new Link()
  agent = new Agent(this)
  data: Snapshot = {tree: [], history: [], warning: '', tabs: {targets: [], active: -1}, icons: {}, moveEvents: []}
  files = !filesOverlay.matches
  filesWidth = 0
  chat = false
  chatWidth = 0
  panelPriority: Panel | null = null
  space = false
  private hasIncomingFiles = false
  overlay?: Overlay
  folder?: string
  expanded = new Set<string>()
  treeReveal = 0
  dialog?: 'open' | 'conflict'
  creating?: {kind: 'folder' | 'note' | 'rename', dir: string, entry?: Entry, blankTab?: Tab}
  confirmation?: Confirmation
  tabs: Tab[] = []
  active = -1
  drafts = new Map<string, Draft>()
  toast?: Row & {description?: string}
  error = ''
  busy = false
  restored = false
  private listeners = new Set<() => void>()
  private version = 0
  private seen = new Set<string>()
  private timer?: ReturnType<typeof setTimeout>
  private deadline?: number
  private work = Promise.resolve()
  private pending = 0
  private sequence = 0
  private storage = Promise.resolve()
  private persisted = ''
  private panelKey?: string
  private resizing = new Set<Panel>()

  constructor() {
    let connected = false
    this.link.changed = () => {
      if (!this.panelKey && this.link.session) this.restorePanels(this.link.session.root)
      const reconnect = !connected && this.link.connected
      connected = this.link.connected
      const draft = this.draft
      // Link has reconciled the snapshot before signalling a connection.
      if (reconnect && draft && changed(draft) && draft.conflict === undefined) {
        this.run(() => this.save(true))
      }
      this.changed()
    }
    this.link.reconcile = data => this.reconcile(data)
    this.link.command = (message,guard) => this.command(message,guard)
    this.link.agent = () => void this.agent.refresh()
  }

  get tab() { return this.tabs[this.active] }
  get page() { return this.tab ? current(this.tab) : undefined }
  get document() { return this.page?.kind === 'blank' ? undefined : this.page }
  get draft() { return this.page && this.drafts.get(this.page.path) }
  get pendingSave() { return this.draft?.pending && this.work }
  get dirty() { return Array.from(this.drafts.values()).some(draft => changed(draft) || draft.pending) }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  snapshot = () => this.version

  changed = () => {
    this.version++
    // Reserve room on the socket for the active view's full action catalog.
    // Inactive tabs can own independent, near-limit states.
    let budget = 512 * 1024
    const encoder = new TextEncoder()
    const active = this.page
    const visible = active?.instance && active.live && {
      instance:active.instance, implementation:active.custom?.implementation, ...active.live
    }
    const custom = visible && encoder.encode(JSON.stringify(visible)).length <= 1100 * 1024 ? visible : undefined
    this.link.publish({
      custom,
      tabs: this.tabs.map(t => {
        const page = current(t)
        const {path, edit, selection, settings, custom, live} = page
        let view:object | undefined
        if (custom) {
          const label = {name:pageTitle(page),implementation:custom.implementation}
          const detail = {...label,settings:live?.settings ?? custom.settings,filters:live?.filters,selection:live?.selection}
          const bytes = encoder.encode(JSON.stringify(detail)).length
          view = bytes > budget ? {...label,truncated:true} : detail
          if (bytes <= budget) budget -= bytes
        }
        return {id: t.id, kind:page.kind, path, edit, selection, settings, view, rev: this.drafts.get(path)?.rev}
      }),
      active: this.active, files: this.files, chat: this.chat, space: this.space,
      folder:this.folder, expandedFolders:this.expanded.size, conversation:this.agent.browsing ? undefined : this.agent.id,
      filesWidth: this.filesWidth, chatWidth: this.chatWidth, dirty: this.dirty,
      unsaved: [...this.drafts.values()].filter(draft => changed(draft) || draft.pending || draft.conflict !== undefined)
        .map(draft => draft.path),
      search: this.overlay && {group:this.overlay.group}, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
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
      catch (e) {
        if (!(e instanceof DraftError)) this.error = e instanceof Error ? e.message : String(e)
      }
      finally {
        this.busy = --this.pending > 0
        this.changed()
        if (!this.busy && this.link.connected) void this.link.refresh()
      }
    })
  }

  showSearch(query?: string, group?: Overlay['group']) {
    if (query === undefined && group === undefined && this.agent.unsentOverlay) {
      this.overlay = this.agent.unsentOverlay
    } else {
      this.overlay = {query:query ?? '', group:group ?? 'All'}
      this.agent.quote(this.overlay)
    }
    this.agent.overlayJob = attention(this.agent.overlays)?.id ?? this.agent.overlayJob ?? this.agent.failedOverlay
    this.changed()
  }

  // Recreate the frame to revoke actions still bound to the old settings.
  private setViewSettings(settings: CustomView['settings']) {
    const page = this.page
    if (!page?.custom || page.viewError) throw Error('Open a view first.')
    page.instance = undefined
    page.live = {settings,filters:null,selection:null,actions:[]}
    page.opened = undefined
    page.scroll = 0
    page.id = crypto.randomUUID()
    this.changed()
  }

  async resetViewSettings(guard?:()=>void) {
    const page = this.page
    if (!page?.custom) throw Error('Open a view first.')
    const saved = {...page}
    await this.load(saved)
    guard?.()
    if (saved.viewError || !saved.custom || saved.path !== page.path || saved.custom.implementation !== page.custom.implementation)
      throw Error(saved.viewError ?? 'The view has changed.')
    Object.assign(page,saved)
    this.setViewSettings(saved.custom.settings)
  }

  private async command(command: Command, guard:()=>void) {
    if (this.dialog || this.confirmation || this.creating || this.busy) throw new Error('Window busy')
    const {action, args} = command
    switch (action) {
      case 'newTab': return this.newTab(guard)
      case 'setFolders': return this.setFolders(args.expand)
      case 'folder': {
        if (args.path && !this.fileEntries(true).some(e => e.dir && e.path === args.path)) throw Error('Folder unavailable.')
        if (args.path.split('/')[0] === '.space') this.space = true
        for (let path = args.path; path; path = parent(path)) this.expanded.add(path)
        this.folder = args.path
        this.treeReveal++
        this.panel('files',true)
        return
      }
      case 'conversation': {
        const chat = await this.agent.transcript(args.conversation)
        guard()
        if (args.message && !chat.messages.some(m => m.id === args.message)) throw Error('Message unavailable.')
        return this.agent.show(chat.id,{message:args.message})
      }
      case 'pin':
        if (args.path !== null && !notePath(args.path)) throw Error('Choose an existing Markdown note.')
        // For an existing conversation the service rechecks the attempt
        // after this acknowledgment, before persisting a new pin.
        if (!this.agent.current) return this.agent.pinTo(args.path)
        return
      case 'open': return this.navigate(args,guard)
      case 'search': return this.showSearch(args.query ?? '',args.group)
      case 'view': return this.openView(args.implementation,args.newTab,guard,args.settings)
      case 'viewSettings': return this.setViewSettings(args.settings)
      case 'resetViewSettings': return this.resetViewSettings(guard)
      case 'chat': case 'files': return this.panel(action, args.show)
      case 'space': this.space = args.show; this.changed(); return
      case 'setWidth': return this.resize(args.panel, args.width)
      case 'activate': return this.activate(args.id,guard)
      case 'close': return this.close(args.id,guard)
      case 'reorder': return this.reorder(args.id, args.before)
      case 'history': return this.openHistory(args.path,guard)
      case 'back': case 'forward': return this.go(action === 'back' ? -1 : 1,guard)
      case 'edit': case 'read': return this.mode(action === 'edit',guard)
      default: throw Error('Unsupported window action')
    }
  }

  fileEntries(showSpace = this.space) {
    return this.data.tree.filter(entry =>
      (showSpace || regular(entry)) && (this.hasIncomingFiles || !incoming(entry.path)))
  }

  setFolders(expand: boolean) {
    if (this.creating) return
    if (expand) {
      for (const entry of this.fileEntries()) if (entry.dir) this.expanded.add(entry.path)
    } else this.expanded.clear()
    this.changed()
  }

  private foreground() {
    this.revealFile()
    const overlay = this.floatingPanel
    if (overlay) {
      this[overlay] = false
      this.savePanels({overlay:null})
    }
  }

  private revealFile() {
    const page = this.document
    if (page && (page.kind !== 'file' || viewPath(page.path))) return
    const path = page?.path
    this.folder = undefined
    if (!path || !this.space && path.startsWith('.space/') || !this.hasIncomingFiles && incoming(path)) return
    for (let dir = parent(path); dir; dir = parent(dir)) this.expanded.add(dir)
    this.treeReveal++
  }

  get floatingPanel() {
    if (this.files && filesOverlay.matches) return 'files'
    if (this.chat && chatOverlay.matches) return 'chat'
    return null
  }

  panel(name: Panel, show: boolean) {
    const previous = this.floatingPanel
    const changes: Panels = {}
    if (this[name] !== show && !(name === 'files' ? filesOverlay : chatOverlay).matches)
      changes[name] = show
    if (show && name === 'chat' && !this.chat && !this.agent.browsing && !this.agent.draft.quote)
      this.agent.quote(this.agent.draft)
    this[name] = show
    if (show && name === 'chat' && filesOverlay.matches) this.files = false
    if (show && name === 'files' && chatOverlay.matches) this.chat = false
    if (this.floatingPanel !== previous) changes.overlay = this.floatingPanel
    this.savePanels(changes)
    this.changed()
  }

  resize(panel: Panel, width: number, dragging = false) {
    const other = panel === 'files' ? 'chat' : 'files'
    const sizes = {
      files: this.filesWidth || Math.min(252, Math.max(215, Math.round(innerWidth * .18))),
      chat: this.chatWidth || Math.min(440, Math.max(320, Math.round(innerWidth / 3)))
    }
    // When both panels already have to shrink, the preferred width of the
    // other side can exceed the remaining space. Let it shrink to its minimum.
    const minimum = {files:180, chat:280}
    const available = innerWidth - 320
    const reserve = sizes.files + sizes.chat > available ? minimum[other] : sizes[other]
    const limit = available - (this[other] && !filesOverlay.matches ? reserve : 0)
    const key = panel === 'files' ? 'filesWidth' : 'chatWidth'
    this[key] = width === 0 ? 0 : Math.max(minimum[panel], Math.min(limit, width))
    this.panelPriority = width === 0 ? null : panel
    this.resizing.add(panel)
    if (!dragging) this.finishResize(panel)
    this.changed()
  }

  finishResize(panel: Panel) {
    if (!this.resizing.delete(panel)) return
    const key = panel === 'files' ? 'filesWidth' : 'chatWidth'
    this.savePanels({[key]: this[key], priority:this.panelPriority})
  }

  // Merge changed fields so another window can still resize the opposite side.
  private savePanels(changes: Panels) {
    if (!this.panelKey || !Object.keys(changes).length) return
    const panels = {...readPanels(this.panelKey), ...changes}
    try { localStorage.setItem(this.panelKey, JSON.stringify(panels)) }
    catch { /* The controls still work with browser storage disabled. */ }
  }

  private restorePanels(root: string) {
    this.panelKey = 'space:panels:' + root
    const panels = readPanels(this.panelKey)
    this.files = filesOverlay.matches ? panels.overlay === 'files' : panels.files ?? true
    this.chat = chatOverlay.matches ? panels.overlay === 'chat' : panels.chat ?? false
    this.filesWidth = panels.filesWidth ?? 0
    this.chatWidth = panels.chatWidth ?? 0
    this.panelPriority = panels.priority ?? null
  }

  private async reconcile(data: Snapshot) {
    if (data.agent) this.agent.state = data.agent
    if (this.restored && this.busy) return
    this.data = data
    this.hasIncomingFiles = data.tree.some(entry => !entry.dir && incoming(entry.path))
    if (!this.hasIncomingFiles) {
      if (this.folder && incoming(this.folder)) this.folder = undefined
      for (const path of this.expanded) if (incoming(path)) this.expanded.delete(path)
    }
    if (!this.restored) {
      data.moveEvents.forEach(event => this.seen.add(event.id))
      const {targets, active} = data.tabs
      for (let i = 0; i < targets.length; i++) {
        const target = targets[i]
        const path = tabFilePath(target)
        const page = path !== undefined ? location(path, 'file') :
          location(':' + target, target === 'blank' || target === 'history' ? target : 'view')
        try { if (page.kind !== 'blank') await this.load(page) } catch { continue }
        if (i >= active && this.active < 0) this.active = this.tabs.length
        this.tabs.push(tab(page))
      }
      if (this.active < 0) this.active = this.tabs.length - 1
      this.revealFile()
      this.restored = true
      this.persisted = JSON.stringify(this.targets())
      return
    }
    for (const event of data.moveEvents) this.follow(event.id, event.moves)
    const files = new Map(data.tree.map(e => [e.path, e]))
    for (const t of this.tabs) for (const page of t.stack) {
      const id = catalogID(page)
      if (id) {
        if (page.catalogRevision !== this.definitionRevision(id)) await this.resolveView(page,id)
        continue
      }
      if (!viewPath(page.path)) continue
      const entry = files.get(page.path)
      if (!entry) {
        // Keep the running instance and its settings but restore the catalog
        // entry, with its own defaults, on the next launch.
        if (page.custom) {
          page.kind = 'view'
          page.path = viewPrefix + page.custom.implementation
          // A background tab restored from disk may not have mounted a frame yet.
          page.live ??= {settings:page.custom.settings,filters:null,selection:null,actions:[]}
          await this.resolveView(page,page.custom.implementation)
        }
      } else if (entry.rev !== page.viewRevision ||
          page.custom && page.catalogRevision !== this.definitionRevision(page.custom.implementation)) {
        const previous = page.custom
        await this.loadView(page)
        if (page.custom && previous && page.live && previous.implementation === page.custom.implementation) {
          page.live.settings = {...page.custom.settings, ...Object.fromEntries(
            Object.entries(page.live.settings).filter(([k,v]) => JSON.stringify(previous.settings[k]) !== JSON.stringify(v))
          )}
        } else page.live = undefined
      }
    }
    for (const [path, draft] of this.drafts) {
      try { await this.reconcileDraft(data, draft, files.get(path), true) }
      catch (e) { this.error = String(e); draft.conflict = null; continue }
      if (this.busy) return
    }
    if (this.link.connected) await this.persist()
  }

  private async reconcileDraft(data: Snapshot, draft: Draft, file: Entry | undefined, background: boolean) {
    const {path} = draft
    // A rename can turn an editable CSV into an ordinary preview.
    if (draft.csv && !csvPath(path)) {
      if (changed(draft) || draft.pending) draft.conflict = null
      else this.drafts.delete(path)
      return
    }
    if (draft.failure?.history && draft.version && data.history.some(r => r.op === draft.version))
      draft.failure = undefined
    if (file?.rev === draft.rev) {
      draft.conflict = undefined
      if (!changed(draft) && !draft.failure?.history) {
        draft.pending = undefined
        draft.failure = undefined
      }
      return
    }
    const disk = !file ? null : draft.csv ? await this.readCsv(path,file.rev) : await this.link.note(path)
    if (background && this.busy) return
    const {pending} = draft
    const accepted = pending && data.drafts?.find(d => d.path === path && d.op === pending.op && d.rev === disk?.rev)
    if (disk && pending && pending.text === disk.text && (accepted || data.history.some(r => r.op === pending.op))) {
      if (draft.csv) draft.csv.savedFrom = pending.base
      draft.rev = disk.rev
      draft.saved = disk.text
      draft.version = accepted?.op
      draft.pending = undefined
      draft.failure = undefined
      draft.conflict = undefined
      if (background && this.link.connected && this.draft === draft && changed(draft))
        this.run(() => this.save(true))
    } else if ((changed(draft) || pending) && disk?.text !== draft.text) {
      draft.conflict = disk
    } else if (disk) Object.assign(draft, buffer(disk), {
      conflict: undefined, pending: undefined, version: undefined, failure: undefined
    })
    else {
      this.drafts.delete(path)
      if (!file) this.remove(path)
    }
  }

  private follow(id: string, moves?: Move[]) {
    if (!moves?.length || this.seen.has(id)) return
    this.seen.add(id)
    const moved = (path: string) => {
      const match = moves.find(m => path === m.from || path.startsWith(m.from + '/'))
      return match ? match.to + path.slice(match.from.length) : path
    }
    for (const t of this.tabs) for (const page of t.stack) {
      if (page.kind === 'file') page.path = moved(page.path)
      if (page.kind === 'history' && typeof page.settings?.scope === 'string') page.settings.scope = moved(page.settings.scope)
      if (page.custom) {
        const remap = (value:unknown) => {
          if (typeof value !== 'string') return value
          const next = moved(value)
          if (value !== next) {
            page.movedSource = id
            page.instance = undefined
          }
          return next
        }
        for (const options of [page.custom.settings,page.live?.settings]) {
          if (!options) continue
          for (const key of ['source','folder']) if (key in options) options[key] = remap(options[key])
          if (Array.isArray(options.sources)) options.sources = options.sources.map(remap)
        }
      }
      if (page.opened) page.opened.path = moved(page.opened.path)
    }
    this.expanded = new Set([...this.expanded].map(moved))
    if (this.folder) this.folder = moved(this.folder)
    this.agent.follow(moved)
    const drafts = new Map<string, Draft>()
    for (const draft of this.drafts.values()) {
      draft.path = moved(draft.path)
      // A replacement may arrive while the editor is disconnected. Keep
      // the unsaved draft so reconciliation can compare it with the new file.
      const prior = drafts.get(draft.path)
      if (!prior || (!changed(prior) && !prior.pending)) drafts.set(draft.path, draft)
    }
    this.drafts = drafts
  }

  private remove(path: string) {
    const active = this.tab
    const previous = this.page
    for (const tab of this.tabs) {
      const before = tab.stack.slice(0, tab.index).filter(p => p.path !== path)
      tab.stack = tab.stack.filter(p => p.path !== path)
      tab.index = Math.min(before.length, tab.stack.length - 1)
    }
    this.tabs = this.tabs.filter(t => t.stack.length)
    this.active = this.tabs.includes(active) ? this.tabs.indexOf(active) : Math.min(this.active, this.tabs.length - 1)
    if (previous !== this.page) this.revealFile()
  }

  private targets() {
    const targets = this.tabs.map(t => {
      const {kind,path} = current(t)
      return kind === 'file' ? tabFileTarget(path) : path.slice(1)
    })
    return {targets,active:this.active}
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

  private definitionRevision(implementation:string) {
    const root = '.space/views/' + implementation
    return this.data.tree.find(f => f.path === root+'/view.md')?.rev ??
      this.data.tree.find(f => f.path === root)?.rev
  }

  private async loadView(page: Page) {
    page.viewRevision = this.data.tree.find(e => e.path === page.path)?.rev
    try {
      page.custom = await this.link.call<CustomView>('readView', {path:page.path})
      page.catalogRevision = this.definitionRevision(page.custom.implementation)
      page.viewError = page.custom.installationError
    } catch (e) {
      page.instance = undefined
      page.viewError = e instanceof Error ? e.message : String(e)
    }
  }

  private async resolveView(page:Page, implementation:string) {
    page.catalogRevision = this.definitionRevision(implementation)
    try {
      const view = await this.link.call<CustomView>('resolveView',{implementation})
      if (catalogID(page) !== implementation) return
      page.custom = view
      page.viewError = undefined
    } catch (e) {
      if (catalogID(page) !== implementation) return
      page.instance = undefined
      page.viewError = e instanceof Error ? e.message : String(e)
    }
  }

  private async readCsv(path:string, base:string):Promise<Note|null> {
    const data = await this.link.call<FilePreviewData>('preview',{path,base})
    return data.kind === 'text' && !data.truncated ? {path,rev:base,text:data.text} : null
  }

  // A complete preview can become editable after an external replacement.
  openCsv(page:Page, file:Note) {
    if (this.page !== page || page.path !== file.path || !csvPath(file.path) || this.drafts.has(file.path)) return
    this.drafts.set(file.path,buffer(file))
    this.changed()
  }

  private async load(page: Page, base?: string) {
    const {path} = page
    const id = catalogID(page)
    if (page.kind === 'file' && csvPath(path)) {
      if (page.selection) throw Error('Choose a Markdown note for a passage.')
      const file = this.data.tree.find(e => !e.dir && e.path === path)
      if (!file) throw Error('File unavailable: ' + path)
      const draft = this.drafts.get(path)
      if (base !== undefined || page.edit) {
        const disk = await this.readCsv(path,base ?? file.rev)
        if (!disk || (draft && (draft.rev !== disk.rev || draft.text !== disk.text)))
          throw Error('CSV unavailable or changed. Refresh before opening it.')
        if (!draft) this.drafts.set(path,buffer(disk))
      }
      return
    }
    if (base !== undefined) {
      if (id) throw Error('Choose a Markdown note.')
      ordinaryNote(path)
    }
    if (id) return this.resolveView(page,id)
    if (viewPath(path)) return this.loadView(page)
    if (page.kind === 'history') return
    if (!markdownPath(path)) {
      if (page.selection || page.edit) throw Error('Choose a Markdown note.')
      if (!this.data.tree.some(e => !e.dir && e.path === path)) throw Error('File unavailable: ' + path)
      return
    }
    if (base !== undefined || !this.drafts.has(path)) {
      const note = await this.link.note(path)
      const draft = this.drafts.get(path)
      // Source offsets belong to the indexed revision. A tab may already have
      // a different buffer even if the file on disk still matches.
      if (base !== undefined) {
        if (note.rev !== base || (draft && (draft.rev !== base || draft.text !== note.text)))
          throw Error('This note changed. Refresh the results before opening it.')
        if (page.selection?.some(offset => offset > note.text.length))
          throw Error('This passage is outside the note.')
      }
      if (!draft) this.drafts.set(path,buffer(note))
    }
  }

  open(path: string, newTab = false, selection?: [number, number], edit = false, background = false,
    searchMatch = false) {
    return this.navigate({path,newTab,selection,edit,background,searchMatch})
  }

  async newTab(guard?:()=>void) {
    await this.finish()
    guard?.()
    await this.place(location(':blank','blank'),true,false)
  }

  openView(id: string, newTab = false, guard?:()=>void, settings?: CustomView['settings']) {
    return this.navigate({kind:'view',path:viewPrefix + id,newTab,settings},guard)
  }

  async openHistory(path?: string, guard?:()=>void) {
    if (path !== undefined && (!notePath(path) || !this.data.tree.some(e => !e.dir && e.path === path)))
      throw Error('Choose a Markdown note.')
    await this.navigate({kind:'history',path:':history',scope:path},guard)
  }

  async navigate({kind='file',path,newTab=false,selection,page:pdfPage,edit=false,background=false,searchMatch=false,csvMatch,base,settings,scope}: Destination,
    guard?:()=>void) {
    if (!background) await this.finish()
    const page = location(path, kind, edit, selection)
    if (pdfPage !== undefined) page.pdfPage = pdfPage
    if (kind === 'history') page.settings = {scope}
    if (selection) page.reveal = searchMatch ? 'search' : 'passage'
    if (csvMatch) page.csvMatch = csvMatch
    await this.load(page,csvMatch?.rev ?? base)
    // The old editor remains live while loading a different note or view.
    if (!background && this.draft && changed(this.draft)) await this.finish()
    guard?.()
    if (settings) page.live = {settings,filters:null,selection:null,actions:[]}
    if (!background && notePath(path) && document.activeElement?.closest('article.note'))
      page.focusReader = true
    await this.place(page,newTab,background)
  }

  async saveVariant(page:Page, path:string) {
    if (page !== this.page || !page.custom) throw Error('View changed')
    const {implementation,settings} = page.custom
    const result = await this.mutate('saveView',{path,implementation,settings:page.live?.settings ?? settings})
    if (result) await this.open(path)
  }

  private async place(page:Page,newTab:boolean,background:boolean) {
    if (!this.tab || newTab || background) {
      this.tabs.push(tab(page))
      if (!background || this.active < 0) this.active = this.tabs.length - 1
    } else if (this.page?.kind === 'blank') {
      this.tab.stack[this.tab.index] = page
    } else {
      this.tab.stack.splice(++this.tab.index, Infinity, page)
    }
    if (!background) this.foreground()
    this.dialog = undefined
    this.changed()
    await this.persist()
  }

  async go(delta: number,guard?:()=>void) {
    await this.finish()
    guard?.()
    if (!this.tab?.stack[this.tab.index + delta]) throw Error('No more pages.')
    this.tab.index += delta
    this.foreground()
    this.changed()
    await this.persist()
  }

  async mode(edit: boolean,guard?:()=>void) {
    // A window command may arrive before the first active preview resolves.
    const page = this.page
    if (page && !this.draft && csvPath(page.path)) {
      const base = this.data.tree.find(entry => entry.path === page.path)?.rev
      if (base) await this.load(page,base)
    }
    if (!this.draft || !page || this.page !== page) throw Error('Open a note or editable CSV file first.')
    if (!edit) await this.finish()
    guard?.()
    this.page.edit = edit
    this.changed()
  }

  async activate(id: string,guard?:()=>void) {
    if (id !== this.tab?.id) await this.finish()
    guard?.()
    const index = this.tabs.findIndex(t => t.id === id)
    if (index < 0) throw Error('Tab unavailable.')
    this.active = index
    this.foreground()
    this.changed()
    await this.persist()
  }

  async close(id: string,guard?:()=>void) {
    const index = this.tabs.findIndex(t => t.id === id)
    if (index < 0) throw Error('Tab unavailable.')
    const active = index === this.active
    if (active) await this.finish()
    guard?.()
    this.tabs.splice(index, 1)
    if (index < this.active || this.active === this.tabs.length) this.active--
    if (active) this.foreground()
    this.changed()
    await this.persist()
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

  async mutate(action: string, args: object, op = crypto.randomUUID() as string, alive = () => true) {
    let result: Result
    try { result = await this.link.call<Result>(action, args, op) }
    catch (e) {
      if (action !== 'task' || !this.link.connected || !(e instanceof TypeError || e instanceof DOMException)) throw e
      const snapshot = await this.link.call<Snapshot>('snapshot')
      if (!alive() || !snapshot.history.some(row => row.op === op)) throw e
      // Only recover an acknowledged edit, with its original operation ID.
      result = await this.link.call<Result>(action, args, op)
    }
    while ('token' in result) {
      if (!alive()) throw Error('View closed.')
      const preview = result
      const accepted = await new Promise<boolean>(answer => {
        this.confirmation = {...preview, answer}
        this.changed()
      })
      this.confirmation = undefined
      if (!accepted || !alive()) return
      result = await this.link.call<Result>('confirm', { token: result.token })
    }
    const row = result.change
    this.follow(row.id, row.moves)
    this.toast = row
    if (action === 'setModel') this.toast = {...row,description:'Codex settings updated'}
    if (action === 'task') {
      const {edit} = args as {edit:TaskEdit}
      this.toast = {...row, description: 'postpone' in edit ? 'Postponed by one day' :
        'done' in edit ? (edit.done ? 'Task completed' : 'Task reopened') :
        edit.due ? 'Due date updated' : 'Due date removed'}
    }
    this.changed()
    return result
  }

  changeTask(path: string, base: string, box: number, edit: TaskEdit) {
    this.run(async () => { await this.mutate('task', {path,base,box,edit}) })
  }

  edit(text: string, group?:object) {
    const draft = this.draft
    if (!draft) return
    if (draft.csv && draft.text !== text) {
      const history = draft.csv
      if (!group || history.group !== group) {
        history.undo.push(draft.text)
        // Bound both the number and total size of full-text undo snapshots.
        let length = history.undo.reduce((sum,entry) => sum + entry.length,0)
        while (history.undo.length > 50 || length > 4 * 1024 * 1024) length -= history.undo.shift()!.length
      }
      if (history.undo.at(-1) === text) {
        history.undo.pop()
        group = undefined
      }
      history.group = group
      history.redo = []
    }
    this.updateDraft(draft,text)
  }

  undoCsv(redo = false) {
    const draft = this.draft
    if (!draft?.csv) return
    const history = draft.csv
    const text = (redo ? history.redo : history.undo).pop()
    if (text === undefined) return
    history.group = undefined
    const destination = redo ? history.undo : history.redo
    destination.push(draft.text)
    this.updateDraft(draft,text)
  }

  private updateDraft(draft:Draft, text:string) {
    draft.text = text
    clearTimeout(this.timer)
    const now = performance.now()
    this.deadline ??= now + 2000
    this.timer = setTimeout(() => {
      this.deadline = undefined
      if (this.draft === draft && (changed(draft) || draft.pending) && this.link.connected && draft.conflict === undefined)
        this.run(async () => { if (this.draft === draft) await this.save(true) })
    }, Math.min(1000, this.deadline - now))
    this.changed()
  }

  private failed(file: Draft, reason: unknown, history: boolean): never {
    const message = reason instanceof Error ? reason.message : String(reason)
    file.failure = {message, history}
    this.changed()
    throw new DraftError(message)
  }

  async retrySave() {
    if (this.draft?.failure?.history) await this.finish()
    else await this.save()
  }

  private async writeDraft({op,...args}: NonNullable<Draft['pending']>) {
    const session = this.link.session
    try { return await this.link.call<DraftWrite>('writeDraft',args,op) }
    catch (e) {
      if (!this.link.connected || !(e instanceof TypeError || e instanceof DOMException)) throw e
      // The write may have reached disk even when its reply was lost.
      // Only replay a receipt the service recognizes, using its original ID.
      const data = await this.link.call<Snapshot>('snapshot')
      if (this.link.session !== session) throw e
      if (!data.drafts?.some(d => d.op === op) && !data.history.some(row => row.op === op)) throw e
      return this.link.call<DraftWrite>('writeDraft',args,op)
    }
  }

  // A file can match the editor while still awaiting its Git version.
  private async finish() {
    const file = this.draft
    if (!file) return
    do {
      await this.save()
      if (file.pending) this.failed(file, Error('Could not verify the last write.'), false)
      const op = file.version
      if (!op) continue
      try {
        if (!this.link.connected) throw Error('Wait for Space to reconnect.')
        const {history} = await this.link.call<{history:Row[]}>('finishDraft', {path: file.path, op})
        // Navigation can expose Undo before the next socket snapshot arrives.
        this.data.history = history
      } catch (e) { this.failed(file, e, true) }
      if (file.version === op) file.version = undefined
      file.failure = undefined
    } while (this.draft === file && changed(file))
  }

  async save(automatic = false) {
    clearTimeout(this.timer)
    this.deadline = undefined
    const file = this.draft
    if (!file || (!changed(file) && !file.pending)) return
    if (file.conflict !== undefined) throw new DraftError('The file changed on disk. Compare before saving.')
    if (!this.link.connected) this.failed(file, Error('Wait for Space to reconnect.'), false)
    const session = this.link.session!
    const prefix = `draft:${session.window}:`
    // Undo can return to the last acknowledged text while the service has
    // already installed a newer write. Resolve that receipt before leaving.
    if (file.pending && (!changed(file) || file.text !== file.pending.text || !file.pending.op.startsWith(prefix))) {
      try {
        const data = await this.link.call<Snapshot>('snapshot')
        await this.reconcileDraft(data, file, data.tree.find(e => e.path === file.path), false)
        if (this.link.session !== session) throw Error('Wait for Space to reconnect.')
      } catch (e) { this.failed(file, e, false) }
      if (file.conflict !== undefined) throw new DraftError('The file changed on disk. Compare before saving.')
      if (!changed(file)) return
    }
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
    const {path, rev:base, pending:last} = file
    const op = last?.op.startsWith(prefix) && last.path === path && last.base === base && last.text === text
      ? last.op : prefix + ++this.sequence
    file.pending = {op, path, text, base}
    try {
      const result = await this.writeDraft(file.pending)
      let saved = text
      const row = result.change
      if (row?.moves?.length) {
        this.follow(row.id,row.moves)
        this.toast = row
        await this.persist()
        // A synchronized rename can also repair links inside this note.
        const disk = await this.link.note(file.path)
        if (disk.rev !== result.rev || (disk.text !== text && file.text !== text)) {
          file.conflict = disk
          throw Error('The file changed on disk after saving.')
        }
        saved = disk.text
        if (file.text === text) file.text = saved
      }
      file.pending = undefined
      file.version = result.pending
      file.saved = saved
      if (file.csv) file.csv.savedFrom = base
      file.rev = result.rev
      if (!result.pending || !file.failure?.history) file.failure = undefined
    } catch (e) { this.failed(file, e, false) }
    if (!automatic && this.draft === file && changed(file)) await this.save()
    this.changed()
  }

  reverse(row: Row) {
    this.run(async () => {
      await this.save()
      await this.mutate(row.state === 'Undone' ? 'redo' : 'undo', {id: row.inverse ?? row.id})
    })
  }
}
