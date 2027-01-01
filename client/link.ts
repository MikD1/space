import type { Command, ReadTextResult, Session, Snapshot } from '../shared/api.ts'

async function post(path: string, value: unknown) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
    signal: AbortSignal.timeout(30000)
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || response.statusText)
  return data
}

type WindowState = { revision: number, [key: string]: unknown }

export class Link {
  session?: Session
  socket?: WebSocket
  connected = false
  indexVersion = 0
  error = ''
  private loading = false
  private queued = false
  private published = ''
  private state = {revision: 0} as WindowState

  changed = () => {}
  agent = () => {}
  reconcile: (snapshot: Snapshot) => Promise<void> = async () => {}
  private commands = new Set<string>()
  command: (message: Command, guard:()=>void) => Promise<void> = async () => {}

  async connect() {
    this.connected = false
    this.changed()
    try {
      const session: Session = await post('/api/session', {})
      if (this.session && this.session.root !== session.root) {
        this.error = 'Workspace changed. Copy unsaved drafts before reloading Space.'
        this.changed()
        return
      }
      this.session = session
      this.changed()
      const params = new URLSearchParams({session: session.session, window: session.window})
      const socket = new WebSocket('/events?' + params)
      this.socket = socket
      socket.onclose = () => {
        this.connected = false
        this.error = 'Disconnected. Keep this window open to preserve unsaved drafts.'
        this.changed()
        setTimeout(() => this.connect(), 900)
      }
      socket.onmessage = event => {
        const message = JSON.parse(event.data)
        if (message.type === 'index') {
          this.indexVersion++
          this.changed()
        }
        if (message.type === 'refresh') void this.refresh()
        if (message.type === 'agent') this.agent()
        if (message.type === 'cancel') this.commands.delete(message.id)
        if (message.type === 'command') void this.handle(message, socket)
      }
    } catch {
      this.error = 'Cannot reach Space. Retrying…'
      this.changed()
      setTimeout(() => this.connect(), 1200)
    }
  }

  async call<T>(action: string, args: object = {}, op?: string): Promise<T> {
    if (!this.session || (!this.connected && op)) throw new Error('Wait for Space to reconnect.')
    const { session, window } = this.session
    const response = await post('/api', { session, window, action, args, op })
    return response.result
  }

  async note(path:string) {
    const {ref,text} = await this.call<ReadTextResult>('read',{path})
    return {...ref,text}
  }

  async refresh() {
    if (this.loading) { this.queued = true; return }
    this.loading = true
    try {
      do {
        this.queued = false
        const socket = this.socket
        const data = await this.call<Snapshot>('snapshot')
        if (socket !== this.socket || socket?.readyState !== WebSocket.OPEN) continue
        await this.reconcile(data)
        if (socket !== this.socket || socket.readyState !== WebSocket.OPEN) continue
        this.error = ''
        if (!this.connected) this.published = ''
        this.connected = true
        this.changed()
      } while (this.queued)
    } catch (e) {
      this.error = String(e)
      this.socket?.close()
    } finally { this.loading = false }
  }

  publish(value: object) {
    const key = JSON.stringify(value)
    if (!this.connected || this.socket?.readyState !== WebSocket.OPEN || key === this.published) return
    this.published = key
    this.state = {...value, revision: this.state.revision + 1}
    this.socket.send(JSON.stringify({type: 'state', state: this.state}))
  }

  private async handle(message: Command, socket: WebSocket) {
    let error
    this.commands.add(message.id)
    const guard = () => {
      if (!this.connected || socket !== this.socket || socket.readyState !== WebSocket.OPEN ||
          !this.commands.has(message.id) || message.revision !== this.state.revision)
        throw new Error('Window changed. Inspect it again.')
    }
    try {
      guard()
      await this.command(message,guard)
    } catch (e) { error = String(e) }
    finally { this.commands.delete(message.id) }
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({type: 'ack', id: message.id, state: this.state, error}))
    }
  }
}
