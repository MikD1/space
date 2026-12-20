import { isUtf8 } from 'node:buffer'
import { createHash, randomUUID } from 'node:crypto'
import { catalog, describe, validate, type Request, type Result } from '../shared/api.ts'
import type { Change, Edit, Move } from '../shared/model.ts'
import { Store, rev } from './store.ts'
import { History } from './history.ts'

export type Actor = { window: string, assignment?: string }
type Plan = { edits: Edit[], moves?: Move[], kept?: boolean }
type Pending = { request: Request, actor: Actor, op: string, fingerprint: string, expires: number }
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

function allowed(path: string) {
  return path.split('/').every(part => part && !['.', '..', '.git'].includes(part)) &&
    !/[\\\u0000]/.test(path) &&
    !/^\.space(?:$|\/(?:pending|changes|chats|assignments|tabs\.md|settings\.md)(?:\/|$))/.test(path)
}

export function checkPath(path: string) {
  if (!allowed(path)) throw Error('Protected or invalid path: ' + path)
}

// A mutation runs synchronously from validation through publication. No other request,
// watcher or confirmation can interleave with a partially committed workspace action.
export class Workspace {
  store: Store
  history: History
  notify: () => void = () => {}
  private pending = new Map<string, Pending>()

  constructor(root: string | Store) {
    this.store = typeof root === 'string' ? new Store(root) : root
    this.history = new History(this.store)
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

  private run(request: Request, op: string | undefined, actor: Actor, approval?: string): unknown {
    const { action, args } = request
    if ('path' in args) checkPath(args.path)
    switch (action) {
      case 'actions': return describe()
      case 'snapshot': return {
        tree: this.store.tree().filter(item => item.path === '.space' || allowed(item.path)),
        history: this.history.rows(), warning: this.store.warning
      }
      case 'detail': {
        const row = this.history.rows().find(row => row.id === args.id)
        if (!row) throw Error('Unknown change')
        row.paths.forEach(checkPath)
        return this.history.detail(args.id)
      }
      case 'read':
      case 'resource': {
        const data = this.store.read(args.path)
        if (!Buffer.isBuffer(data)) throw Error('File unavailable: ' + args.path)
        const revision = rev(data)
        if (action === 'resource') {
          if (revision !== args.base) throw Error('Resource changed')
          return { path: args.path, rev: revision, base64: data.toString('base64') }
        }
        if (!isUtf8(data) || data.includes(0)) throw Error('Not a UTF-8 text file')
        return { path: args.path, rev: revision, text: data.toString() }
      }
      case 'confirm': {
        const item = this.pending.get(args.token)
        if (actor.assignment || !item || item.expires < Date.now() || item.actor.window !== actor.window)
          throw Error('Confirmation expired or unavailable')
        this.pending.delete(args.token)
        return this.run(item.request, item.op, item.actor, item.fingerprint)
      }
      case 'command':
      case 'inspect': throw Error('Window unavailable')
    }
    if (!op || op.length > 160) throw Error('An operation ID is required')
    const hash = digest([action, args, actor.assignment])
    const prior = this.history.findOp(op)
    if (prior && prior.hash !== hash) throw Error('Operation ID reused with different arguments')
    if (prior && !prior.members) return { change: prior }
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
      switch (action) {
        case 'save': {
          if (!/\.md$/i.test(args.path) || args.text.includes('\0') || !args.text.isWellFormed())
            throw Error('Expected a Markdown file')
          const live = this.store.read(args.path)
          if (live === 'dir' || Buffer.isBuffer(live) && (!isUtf8(live) || live.includes(0)))
            throw Error('Cannot replace a folder or binary file with text')
          plan = { edits: [{ path: args.path, base: args.base, data: Buffer.from(args.text) }] }
          break
        }
        case 'mkdir':
          plan = { edits: [{ path: args.path, base: 'absent', data: 'dir' }] }
          break
        case 'delete': {
          if (this.store.revision(args.path) !== args.base || args.base === 'absent')
            throw Error('Deletion target changed')
          const entries = this.store.tree().filter(e => e.path === args.path || e.path.startsWith(args.path + '/'))
          if (!entries.length) throw Error('Target missing')
          plan = { edits: entries.reverse().map(e => ({ path: e.path, base: e.rev, data: null })) }
          break
        }
        default: {
          if (!inverse) throw Error('Missing change ID')
          const row = this.history.rows().find(row => row.id === inverse)
          if (!row) throw Error('Unknown change')
          row.paths.forEach(checkPath)
          plan = this.history.inverse(inverse, redo)
        }
      }
      const { edits, moves, kept } = plan
      for (const edit of edits) checkPath(edit.path)
      const targets = edits.filter(edit => edit.data === null && !moves?.some(move => move.from === edit.path))
        .map(edit => ({ path: edit.path, rev: edit.base, dir: edit.base === 'dir' }))
      if (targets.length) {
        const fingerprint = digest([currentOp, currentHash, targets])
        if (approval) {
          if (fingerprint !== approval) throw Error('Deletion targets changed. Please review again.')
          approval = undefined
        } else {
          const token = randomUUID()
          for (const [key, item] of this.pending)
            if (item.expires < Date.now() || item.op === op) this.pending.delete(key)
          this.pending.set(token, { request, actor, op, fingerprint, expires: Date.now() + 600_000 })
          return { token, targets }
        }
      } else if (approval) throw Error('Deletion targets changed. Please review again.')
      const change: Change = {
        id: randomUUID(), op: currentOp, hash: currentHash, time: new Date().toISOString(),
        origin: actor.assignment ? 'Codex' : 'You', assignment: actor.assignment,
        action: inverse ? (redo ? 'redo' : 'undo') : action, paths: edits.map(e => e.path),
        dirsBefore: edits.filter(e => e.base === 'dir').map(e => e.path),
        dirsAfter: edits.filter(e => e.data === 'dir').map(e => e.path),
        moves, inverse, kept, group: group ? op : undefined, members: index === 0 ? members : undefined
      }
      this.store.commit(change, edits)
      this.notify()
      const saved = this.history.findOp(currentOp)
      if (!saved || saved.id !== change.id) throw Error('Change unavailable. Check recovery status.')
      result = { change: saved }
    }
    return result
  }
}
