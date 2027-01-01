import { isUtf8 } from 'node:buffer'
import { createHash, randomUUID } from 'node:crypto'
import { extname } from 'node:path'
import { catalog, describe, validate, type Request, type Result } from '../shared/api.ts'
import { editCsv, parseCsv } from '../shared/csv.ts'
import { incoming } from '../shared/incoming.ts'
import { copyEffect } from './incoming.ts'
import type { Change, Move, Row } from '../shared/model.ts'
import { requireChoice, type AgentModel } from '../shared/models.ts'
import { viewPath } from '../shared/views.ts'
import { Store, rev, type StoredEdit } from './store.ts'
import { planPatch } from './patch.ts'
import { transcriptPath } from './citations.ts'
import { History } from './history.ts'
import { taskPlan } from './tasks.ts'
import { ViewCatalog, attachment, sources } from './views.ts'
import { readTabs, writeTabs } from './tabs.ts'
import { preview } from './file-preview.ts'
import { listFiles } from './file-list.ts'
import { csvReferences } from './csv-references.ts'
import { allowed, availableUploadPath, checkName, checkPath, iconEdit, modelEdit, modelSettings, planMove, planSave,
  readCsvSource, references, removeIcons, settings, settingsPreview, viewMetadata, within, workspaceSettings } from './files.ts'
export { checkPath } from './files.ts'

export type Actor = {
  window: string, assignment?: string, attempt?: string,
  invocation?: { instance:string, name:string, revision:number }
}
type Plan = { edits: StoredEdit[], moves?: Move[], kept?: boolean, implementation?:string, variants?:string[] }
// Only the private download action creates this request. The browser's
// upload schema and its image-only destination rules stay unchanged.
type Download = {action:'downloadAttachment', args:{path:string,data:Buffer}, hash:string}
type Pending = { request: Request | Download, window: string, op: string, fingerprint: string, expires: number }
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

function historicalPath(path: string) {
  if (incoming(path)) throw Error('Incoming files have no workspace history.')
  if (path !== settings) checkPath(path)
}

// A heading change can repair links inside the renamed note. A replay must
// acknowledge the bytes from that edit, even if a newer version is now live.
function draftReceipt(history: History, row: Row, path: string, text: string) {
  const moved = row.moves?.find(move => move.from === path)
  const saved = moved ? history.detail(row.id).find(file => file.path === moved.to)?.after : text
  if (saved == null) throw Error('Saved version unavailable.')
  return {rev:rev(Buffer.from(saved)), change:row}
}

// A mutation runs synchronously from validation through publication. No other request,
// watcher or confirmation can interleave with a partially committed workspace action.
export class Workspace {
  store: Store
  history: History
  models: AgentModel[] = []
  private views: ViewCatalog
  notify: () => void = () => {}
  indexUpdate: (paths:string[]) => void = () => {}
  hasUnsavedDraft: (path:string) => boolean = () => false
  private pending = new Map<string, Pending>()

  constructor(root: string | Store, viewDirectory?:string) {
    this.store = typeof root === 'string' ? new Store(root) : root
    this.history = new History(this.store)
    this.views = new ViewCatalog(this.store,viewDirectory)
  }

  poll() {
    const warning = this.store.warning
    try {
      if (this.store.observe() || warning !== this.store.warning) this.notify()
    } catch (error) {
      this.store.warning = String(error)
      if (warning !== this.store.warning) this.notify()
    }
  }

  execute(action: string, args: unknown, op: string | undefined, actor: Actor) {
    const request = validate(action, args)
    const result = this.run(request, op, actor)
    catalog[request.action].result.parse(result)
    return result
  }

  private priorOperation(op:string, hash:string) {
    const prior = this.history.findOp(op)
    if (prior && prior.hash !== hash) throw Error('Operation ID reused with different arguments')
    return prior
  }

  private priorEffect(actor:Actor, effect:string) {
    return this.history.rows(true).find(row =>
      row.assignment === actor.assignment && row.effect === effect && row.attempt !== actor.attempt)
  }

  // Identify this download by the request, even if a later GET would return
  // different bytes. Check before going online and again at publication.
  prepareAttachmentDownload(op:string, actor:Required<Pick<Actor,'window'|'assignment'|'attempt'>>, url:string, name:string) {
    const hash = digest(['downloadAttachment',url,name,actor.assignment])
    const prior = this.priorOperation(op,hash) ?? this.priorEffect(actor,hash)
    if (prior) return {change:prior}
    return {save:(month:string,data:Buffer) => {
      const path = '.space/attachments/'+month+'/'+name
      return this.run({action:'downloadAttachment',args:{path,data},hash},op,actor)
    }}
  }

  copyIncoming(op:string, actor:Required<Pick<Actor,'window'|'assignment'|'attempt'>>,
    {path,base,to}:{path:string,base:string,to:string}) {
    const {assignment,attempt} = actor
    if (!assignment || !attempt || !actor.window || !/^[\w:-]{1,160}$/.test(op))
      throw Error('Provide a stable op for this change.')
    checkPath(path)
    checkPath(to)
    if (!path.startsWith('Incoming/') || !/^[a-f0-9]{64}$/.test(base)) throw Error('Expected an Incoming file and revision.')
    if (incoming(to) || /^\.space(?:\/|$)/i.test(to) || viewPath(to))
      throw Error('Expected a new ordinary workspace file.')
    const hash = copyEffect(assignment,path,base,to)
    // A reply may be lost even after cleanup, a move or an explicit Undo.
    // Return the original receipt and current state without recreating it.
    let saved = this.priorOperation(op,hash) ?? this.priorEffect(actor,hash)
    if (!saved) {
      checkName(this.store.tree(),to)
      const change:Change = {
        id:randomUUID(), op, hash, effect:hash, time:new Date().toISOString(),
        action:'copyIncoming', origin:'Codex', assignment, attempt, paths:[to]
      }
      this.store.commit(change,[{path:to,base:'absent',data:{source:path,revision:base}}])
      this.update([to])
      this.notify()
      saved = this.history.findOp(op)
      if (saved?.id !== change.id) throw Error('Change unavailable. Check recovery status.')
    }
    if (!saved.savedRev) throw Error('Saved version unavailable.')
    return {change:saved,rev:saved.savedRev}
  }

  private update(paths: string[]) {
    try { this.indexUpdate(paths) }
    catch { this.store.warning = 'Saved. Search will catch up when indexing resumes.' }
  }

  private run(request: Request | Download, op: string | undefined, actor: Actor, approval?: string): unknown {
    const { action, args } = request
    if ('path' in args) {
      checkPath(args.path)
      if (incoming(args.path) && (action === 'downloadAttachment' || catalog[action].mutation))
        throw Error('Incoming is temporary. Ordinary workspace edits are unavailable there.')
    }
    if (action === 'move' && incoming(args.to)) throw Error('Cannot move files into Incoming.')
    if ((action === 'writeDraft' || action === 'finishDraft') &&
        (actor.assignment || actor.invocation || !actor.window)) throw Error('Only the editor can save drafts.')
    switch (action) {
      case 'actions': return describe()
      case 'snapshot': {
        const tree = this.store.tree(false,undefined,!actor.assignment)
          .filter(item => item.path === '.space' || allowed(item.path))
        const moveEvents = this.history.moveEvents()
        let tabs = {targets:[] as string[],active:-1}, warning = this.store.warning
        try { tabs = readTabs(this.store,tree,moveEvents) }
        catch { warning = (warning + ' Cannot restore local tabs.').trim() }
        const drafts = actor.assignment ? undefined : this.store.draftWrites()
        return { tree, history: this.history.rows(true), drafts, warning, tabs, moveEvents, ...workspaceSettings(this.store) }
      }
      case 'modelSettings': return {...modelSettings(this.store), models:this.models}
      case 'sources': return sources(this.store)
      case 'files': return listFiles(this.store,args)
      case 'csv': {
        const data = readCsvSource(this.store,args.path)
        if (!data) throw Error('File unavailable: ' + args.path)
        const {header,rows} = parseCsv(data.toString())
        return {path:args.path,rev:rev(data),header,rows}
      }
      case 'csvLinks': return csvReferences(this.store,args)
      case 'attachment': return attachment(this.store,args.path)
      case 'views': return this.views.list()
      case 'resolveView': return this.views.resolve(args.implementation,this.history.moveEvents())
      case 'example': return this.views.example(args.implementation)
      case 'loadSource': return this.views.loadSource(args.implementation)
      case 'readView': return this.views.read(args.path)
      case 'search':
      case 'links':
      case 'tasks':
      case 'retryIndex': throw Error('Index queries require the asynchronous service')
      case 'saveTabs':
        if (actor.assignment) throw Error('Use an acknowledged window command to change tabs')
        return writeTabs(this.store,args,this.history.moveEvents())
      case 'finishDraft':
        this.store.finishDraft(args.path,args.op)
        this.notify()
        return {ok:true,history:this.history.rows(true)}
      case 'references': {
        const targets = this.store.tree().filter(e => within(e.path,args.path))
        if (!targets.length) throw Error('Target missing')
        return { references: references(this.store,new Set(targets.map(e => e.path)),false) }
      }
      case 'detail': {
        const row = this.history.rows(true).find(row => row.id === args.id)
        if (!row) throw Error('Unknown change')
        row.paths.forEach(historicalPath)
        const detail = this.history.detail(args.id)
        if (!actor.assignment) return detail
        return detail.map(file => file.path === settings
          ? {...file,before:settingsPreview(file.before),after:settingsPreview(file.after)} : file)
      }
      case 'preview':
        if (actor.assignment || actor.invocation || !actor.window) throw Error('Only the browser can preview files.')
        return preview(this.store,args.path,args.base)
      case 'read':
      case 'resource': {
        const base = actor.assignment || incoming(args.path)
          ? action === 'resource' ? args.base : this.store.revision(args.path)
          : undefined
        const data = base === undefined ? this.store.read(args.path) : this.store.readPreview(args.path,base,32*1024*1024,
          'Use the readRange action or a script for large files.').data
        if (!Buffer.isBuffer(data)) throw Error('File unavailable: ' + args.path)
        const revision = base ?? rev(data)
        if (action === 'resource') {
          if (revision !== args.base) throw Error('Resource changed')
          return { path: args.path, rev: revision, base64: data.toString('base64') }
        }
        if (!isUtf8(data) || data.includes(0)) throw Error('Not a UTF-8 text file')
        return { path: args.path, rev: revision, text: data.toString() }
      }
      case 'confirm': {
        const item = this.pending.get(args.token)
        if (actor.assignment || !item || item.expires < Date.now() || item.window !== actor.window)
          throw Error('Confirmation expired or unavailable')
        this.pending.delete(args.token)
        return this.run(item.request, item.op, actor, item.fingerprint)
      }
      case 'invokeView':
      case 'command':
      case 'inspect': throw Error('Window unavailable')
    }
    if (!op || op.length > 160) throw Error('An operation ID is required')
    const identity = request.action === 'downloadAttachment' ? request.hash : digest([action,args,actor.assignment])
    const hash = actor.invocation ? digest([action,args,actor.assignment,actor.invocation]) : identity
    const prior = this.priorOperation(op,hash)
    if (prior && !prior.members) return action === 'writeDraft'
      ? draftReceipt(this.history,prior,args.path,args.text) : { change: prior }
    const pending = this.store.replayDraft(op,hash)
    if (pending) return pending
    if (action !== 'writeDraft' && /^draft:[a-f0-9-]{36}:\d+$/.test(op)) throw Error('Operation ID reused outside the editor')
    // A fresh temporary thread may choose a new operation ID after losing
    // a reply. Match the exact logical request across attempts as well.
    const effect = actor.attempt ? identity : undefined
    if (effect && !prior && !['undoGroup','redoGroup'].includes(action)) {
      const completed = this.priorEffect(actor,effect)
      if (completed) return {change:completed}
    }
    const group = action === 'undoGroup' || action === 'redoGroup'
    const redo = action === 'redo' || action === 'redoGroup'
    const members = group ? prior?.members ?? this.history.members(args.assignment, redo) : undefined
    if (members && !members.length) throw Error('No matching changes')
    let result: Result | undefined
    for (let index = 0; index < (members?.length ?? 1); index++) {
      const currentOp = index === 0 ? op : digest([op, index])
      const currentHash = index === 0 ? hash : digest([hash, index, members])
      const done = this.history.findOp(currentOp)
      if (done) {
        if (done.hash !== currentHash) throw Error('Operation ID reused with different arguments')
        result = { change: done }
        continue
      }
      const inverse = members?.[index] ?? (action === 'undo' || action === 'redo' ? args.id : undefined)
      let plan: Plan
      let accepted: (() => void) | undefined
      switch (action) {
        case 'patch':
          plan = planPatch(this.store,this.views,args.base,args.patch)
          break
        case 'saveCustom':
          plan = this.views.saveCustom(args)
          break
        case 'updateSource':
          plan = this.views.updateSource(args.implementation,args.base,args.source)
          break
        case 'task':
          plan = taskPlan(this.store,args)
          break
        case 'editCsv': {
          const {path,base,edit} = args
          const data = readCsvSource(this.store,path)
          if (!data || rev(data) !== base) throw Error('Stale revision for ' + path + '. Refresh the view.')
          const text = data.toString(), next = editCsv(text,edit)
          if (text === next) throw Error('The CSV already has this value.')
          plan = {edits:[{path,base,data:Buffer.from(next)}]}
          break
        }
        case 'saveView':
          plan = this.views.saveView(args)
          break
        case 'restore':
          checkPath(args.source)
          if (this.hasUnsavedDraft(args.path)) throw Error('Resolve the open draft before restoring this version.')
          plan = this.history.restore(args)
          break
        case 'writeDraft':
        case 'save':
          if (action === 'writeDraft' && (args.base === 'absent' || within(args.path,'.space/views')))
            throw Error('Expected an existing editable file.')
          plan = planSave(this.store,args.path,args.base,args.text)
          if (action === 'writeDraft' && !plan.moves) {
            const receipt = this.store.writeDraft(args.path,args.base,args.text,actor.window,op,hash)
            this.update([args.path])
            this.notify()
            return receipt
          }
          if (action === 'writeDraft') accepted = this.store.checkWrite(actor.window,op)
          break
        case 'move':
          plan = planMove(this.store,args.path,args.to,undefined,args.base)
          break
        case 'icon':
          plan = { edits:[iconEdit(this.store,args.path,args.icon)] }
          break
        case 'setModel':
          if (args.choice) requireChoice(this.models,args.choice)
          plan = { edits:[modelEdit(this.store,args.base,args.scope,args.choice)] }
          break
        case 'downloadAttachment':
        case 'upload': {
          const extension = extname(args.path)
          if (action === 'upload' && (!/^\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(extension) || !args.base64))
            throw Error('Expected an image')
          const tree = this.store.tree()
          const rename = action === 'downloadAttachment' || args.onConflict === 'rename'
          const path = rename ? availableUploadPath(tree,args.path,extension) : args.path
          checkName(tree,path)
          const data = action === 'downloadAttachment' ? args.data : Buffer.from(args.base64,'base64')
          plan = { edits: [{path,base:'absent',data}] }
          break
        }
        case 'mkdir':
          checkName(this.store.tree(),args.path)
          plan = { edits: [{ path: args.path, base: 'absent', data: 'dir' }] }
          break
        case 'delete': {
          if (this.store.revision(args.path) !== args.base || args.base === 'absent')
            throw Error('Deletion target changed')
          const entries = this.store.tree().filter(e => e.path === args.path || e.path.startsWith(args.path + '/'))
          if (!entries.length) throw Error('Target missing')
          plan = { edits: [
            ...entries.reverse().map(e => ({ path: e.path, base: e.rev, data: null })),
            ...removeIcons(this.store,new Set(entries.map(e => e.path)))
          ] }
          break
        }
        default: {
          if (!inverse) throw Error('Missing change ID')
          const row = this.history.rows().find(row => row.id === inverse)
          if (!row) throw Error('Unknown change')
          row.paths.forEach(historicalPath)
          plan = this.history.inverse(inverse, redo)
        }
      }
      const { edits, moves, kept } = plan
      for (const edit of edits) {
        if (incoming(edit.path)) throw Error('Incoming files have no workspace history.')
        if (moves && transcriptPath(edit.path) && Buffer.isBuffer(edit.data)) continue
        // A move may repair source references in place, never move the implementation itself.
        if (moves && viewMetadata(edit.path) && Buffer.isBuffer(edit.data) && edit.base !== 'absent') continue
        if (edit.path === settings && (inverse || action === 'icon' || action === 'setModel' || action === 'delete' || moves)) continue
        checkPath(edit.path)
        if (within(edit.path,'.space/views') && !inverse && action !== 'saveCustom' && action !== 'updateSource' && action !== 'patch')
          throw Error('Use the shared implementation editor to change view code')
      }
      const targets = edits.filter(edit => edit.path !== settings && edit.data === null && !moves?.some(move => move.from === edit.path))
        .map(edit => ({ path: edit.path, rev: edit.base, dir: edit.base === 'dir' }))
      // Verify incoming links for both origins. Only manual deletions need a preview.
      const links = targets.length ? references(this.store,new Set(targets.map(e => e.path))) : undefined
      if (links && !actor.assignment) {
        const fingerprint = digest([currentOp, currentHash, targets, links])
        if (approval) {
          if (fingerprint !== approval) throw Error('Deletion targets changed. Please review again.')
          approval = undefined
        } else {
          const token = randomUUID()
          for (const [key, item] of this.pending)
            if (item.expires < Date.now() || item.op === op) this.pending.delete(key)
          this.pending.set(token, { request, window:actor.window, op, fingerprint, expires:Date.now() + 600_000 })
          return { token, targets, references: links }
        }
      } else if (approval) throw Error('Deletion targets changed. Please review again.')
      const change: Change = {
        id: randomUUID(), op: currentOp, hash: currentHash, time: new Date().toISOString(),
        implementation:plan.implementation, variants:plan.variants,
        origin: actor.assignment ? 'Codex' : 'You', assignment: actor.assignment,
        attempt:actor.attempt, effect,
        action: inverse ? (redo ? 'redo' : 'undo') : action === 'writeDraft' ? 'save' : action,
        paths: edits.map(e => e.path).filter(path => !transcriptPath(path)),
        dirsBefore: edits.filter(e => e.base === 'dir').map(e => e.path),
        dirsAfter: edits.filter(e => e.data === 'dir').map(e => e.path),
        moves, inverse, kept, group: group ? op : undefined, members: index === 0 ? members : undefined
      }
      this.store.commit(change, edits)
      accepted?.()
      this.update(edits.map(e => e.path))
      if (moves?.length) {
        try { readTabs(this.store,this.store.tree(),this.history.moveEvents(),true) }
        catch { this.store.warning = 'Move saved. Check local tabs before closing Space.' }
      }
      this.notify()
      const saved = this.history.findOp(currentOp)
      if (!saved || saved.id !== change.id) throw Error('Change unavailable. Check recovery status.')
      if (action === 'writeDraft') return draftReceipt(this.history,saved,args.path,args.text)
      result = { change: saved }
    }
    return result
  }
}
