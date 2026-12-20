import { Link } from './link.ts'
import type { Note, Result, Snapshot } from '../shared/api.ts'
import type { Entry, Row } from '../shared/model.ts'

export const narrow = () => matchMedia('(max-width: 800px)').matches
export const notePath = (path: string) => /\.md$/i.test(path) && !/\.view\.md$/i.test(path)
export const title = (path: string) => path.split('/').at(-1)!.replace(/\.md$/i, '')
export const regular = (entry: Entry) => entry.path.split('/')[0] !== '.space'
type Draft = Note & { saved: string, conflict?: Note | null }

export class SpaceWindow {
  link = new Link()
  data: Snapshot = {tree: [], history: [], warning: ''}
  files = !narrow()
  chat = false
  dialog?: 'open' | 'history' | 'conflict'
  creating?: 'folder' | 'note'
  draft?: Draft
  toast?: Row
  error = ''
  busy = false
  private listeners = new Set<() => void>()
  private version = 0

  constructor() {
    this.link.changed = this.changed
    this.link.reconcile = async data => {
      this.data = data
      const draft = this.draft
      if (!draft || this.busy) return
      const file = data.tree.find(e => e.path === draft.path)
      if (file?.rev === draft.rev) { draft.conflict = undefined; return }
      const disk = file ? await this.link.call<Note>('read', { path: draft.path }) : null
      if (draft !== this.draft || this.busy) return
      if (this.dirty && disk?.text !== draft.text) draft.conflict = disk
      else this.draft = disk ? {...disk, saved: disk.text} : undefined
    }
    this.link.command = async command => {
      if (this.dialog || this.creating || this.busy) throw new Error('Window busy')
      if (command.action === 'open') await this.open(command.args.path)
      else this.panel(command.action, command.args.show)
    }
  }

  get dirty() { return this.draft && this.draft.text !== this.draft.saved }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  snapshot = () => this.version

  changed = () => {
    this.version++
    this.link.publish({
      tabs: this.draft ? [{id: 'main', path: this.draft.path, rev: this.draft.rev}] : [],
      active: this.draft ? 0 : -1,
      files: this.files, chat: this.chat, dirty: Boolean(this.dirty)
    })
    for (const listener of this.listeners) listener()
  }

  run(work: () => Promise<void>) {
    if (this.busy) return
    this.busy = true
    this.error = ''
    this.changed()
    void work().catch(e => { this.error = e.message }).finally(() => {
      this.busy = false
      this.changed()
      void this.link.refresh()
    })
  }

  panel(name: 'files' | 'chat', show: boolean) {
    this[name] = show
    if (show && narrow()) this[name === 'files' ? 'chat' : 'files'] = false
    this.changed()
  }

  requireSaved() {
    if (this.dirty) throw new Error('Save your draft first.')
  }

  async open(path?: string) {
    this.requireSaved()
    if (path && !notePath(path)) throw new Error('Choose a Markdown note.')
    const file = path && await this.link.call<Note>('read', {path})
    this.requireSaved()
    this.draft = file ? {...file, saved: file.text} : undefined
    this.dialog = undefined
    if (narrow()) this.files = this.chat = false
    this.changed()
  }

  async mutate(action: string, args: object) {
    let result = await this.link.call<Result>(action, args, crypto.randomUUID())
    if ('token' in result) {
      if (!confirm('Delete these items?\n' + result.targets.map(e => e.path).join('\n'))) return
      result = await this.link.call<Result>('confirm', { token: result.token })
    }
    if ('change' in result) this.toast = result.change
    this.changed()
  }

  async create(name: string) {
    const folder = this.creating === 'folder'
    const path = folder ? name.trim() : name.trim().replace(/\.md$/i, '') + '.md'
    if (!name.trim() || /^[.]|[\\/:*?"<>|]/.test(path)) throw new Error('Choose a valid name.')
    if (this.data.tree.some(e => e.path.toLowerCase() === path.toLowerCase())) {
      throw new Error('That name is already in use.')
    }
    this.requireSaved()
    if (folder) await this.mutate('mkdir', {path})
    else {
      await this.mutate('save', {path, text: '', base: 'absent'})
      await this.open(path)
    }
    this.creating = undefined
  }

  save() {
    const file = this.draft
    if (!file || !this.dirty || this.busy) return
    this.run(async () => {
      const {path, text, rev} = file
      if (file.conflict !== undefined) throw new Error('The file changed on disk. Compare before saving.')
      await this.mutate('save', {path, text, base: rev})
      const disk = await this.link.call<Note>('read', {path})
      if (disk.text !== text) {
        file.conflict = disk
        throw new Error('The file changed on disk after saving.')
      }
      file.saved = text
      file.rev = disk.rev
    })
  }

  reverse(row: Row) {
    this.run(async () => {
      this.requireSaved()
      await this.mutate(row.state === 'Undone' ? 'redo' : 'undo', {id: row.id})
    })
  }
}
