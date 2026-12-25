import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { createServer, type IncomingMessage } from 'node:http'
import { basename, extname, join, relative } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { WebSocket, WebSocketServer } from 'ws'
import { catalog, clientEvent, envelope, sessionSchema, validate, type Request, type WindowState } from '../shared/api.ts'
import { viewOperation, viewState } from '../shared/bridge.ts'
import { asQuery } from '../shared/tasks.ts'
import { SearchIndex } from './search.ts'
import { Workspace, checkPath } from './workspace.ts'
import { viewReferences } from './views.ts'

import { agentRequest } from '../shared/agent.ts'
import type { Driver } from './driver.ts'
import { Assignments } from './assignments.ts'
import { toolServer } from './tools.ts'
import { instructions } from './guidance.ts'

const dist = join(import.meta.dirname, '..', 'dist')
const mime: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }

function asset(url: string) {
  const name = url === '/' || url === '/index.html' ? 'index.html' : url.slice(1)
  if (name !== 'index.html' && name !== 'frame.html' && !/^assets\/[\w.-]+\.(js|css)$/.test(name)) return
  const path = join(dist, name)
  if (!existsSync(path) || realpathSync(path) !== path) return
  return { type: mime[extname(path)], data: readFileSync(path) }
}

async function body(req: IncomingMessage) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw Error('Expected JSON')
  const buffers: Buffer[] = []
  let length = 0
  for await (const chunk of req) {
    length += chunk.length
    if (length > 32 * 1024 * 1024) throw Error('Request too large')
    buffers.push(chunk)
  }
  try { return JSON.parse(Buffer.concat(buffers).toString()) }
  catch { throw Error('Invalid JSON') }
}

type WindowRequest = Extract<Request, {action:'command'|'inspect'}>
class WindowChanged extends Error {
  state: WindowState
  constructor(message: string, state: WindowState) {
    super(message)
    this.state = state
  }
}
type Client = {
  updated: number
  followsIndex?: boolean
  socket?: WebSocket
  state?: WindowState
  pending?: { id: string, attempt?: string, resolve: (value: WindowState) => void, reject: (error: Error) => void }
}

async function dispatch(client: Client, request: WindowRequest, attempt?:string) {
  if (client.socket?.readyState !== WebSocket.OPEN || !client.state) throw Error('Window unavailable')
  if (request.action === 'inspect') return client.state
  if (client.pending || client.state.revision !== request.args.revision)
    throw new WindowChanged('Window changed. Inspect it again.', client.state)
  if (request.args.action === 'open') checkPath(request.args.args.path)
  if (request.args.action === 'history' && request.args.args.path) checkPath(request.args.args.path)
  if ((request.args.action === 'view' || request.args.action === 'viewSettings') && request.args.args.settings)
    viewReferences(request.args.args.settings)
  const socket = client.socket
  const id = randomUUID()
  let timer: NodeJS.Timeout | undefined
  try {
    return await new Promise<WindowState>((resolve, reject) => {
      timer = setTimeout(() => reject(Error('Command unacknowledged. Inspect the window again.')), 5000)
      client.pending = { id, attempt, resolve, reject }
      socket.send(JSON.stringify({ type: 'command', id, ...request.args }))
    })
  } catch (e) {
    if (!(e instanceof WindowChanged) && socket.readyState === WebSocket.OPEN)
      socket.send(JSON.stringify({type:'cancel',id}))
    throw e
  } finally {
    clearTimeout(timer)
    delete client.pending
  }
}

function connect(client: Client, socket: WebSocket, revoke:(instance:string)=>void) {
  function replace(state?:WindowState) {
    const old = client.state?.custom as {instance?:string} | undefined
    const next = state?.custom as {instance?:string} | undefined
    if (old?.instance && old.instance !== next?.instance) revoke(old.instance)
    client.state = state
  }
  client.socket = socket
  socket.on('error', () => socket.terminate())
  socket.on('close', () => {
    if (client.socket !== socket) return
    client.updated = Date.now()
    delete client.socket
    replace()
    client.pending?.reject(Error('Window disconnected'))
  })
  socket.on('message', data => {
    try {
      const event = clientEvent.parse(JSON.parse(data.toString()))
      if (event.type === 'ack' && client.pending?.id !== event.id) return
      if (!client.state || client.state.revision <= event.state.revision) replace(event.state)
      if (event.type === 'ack') {
        if (event.error) client.pending?.reject(new WindowChanged(event.error, client.state!))
        else client.pending?.resolve(client.state!)
      }
    } catch { socket.close(1008) }
  })
  socket.send(JSON.stringify({ type:'refresh' }))
}

export async function start(root: string, port = 4317, driver?:Driver) {
  if (!root || !Number.isInteger(port) || port < 0 || port > 65535) throw Error('Expected a workspace path and valid port')
  const selected = realpathSync(root)
  if (!relative(selected, dist).startsWith('../') || !relative(dist, selected).startsWith('../'))
    throw Error('Workspace must be separate from the application assets')
  const workspace = new Workspace(selected)
  const session = randomUUID()
  const identity = createHash('sha256').update(workspace.store.root).digest('hex')
  const clients = new Map<string, Client>()
  workspace.hasUnsavedDraft = path => [...clients.values()].some(client => client.state?.unsaved?.includes(path))
  const attempts = new Map<string,{ attempt:string, window:string, used:Set<string> }>()
  function revoke(assignment:string,attempt:string,window:string) {
    const pending = clients.get(window)?.pending
    if (pending?.attempt === attempt) pending.reject(Error('Assignment attempt unavailable'))
    workspace.revoke(assignment,attempt)
  }
  function activateAttempt(assignment:string,attempt:string,window:string) {
    if (!assignment || !attempt || !window) throw Error('Missing assignment authority')
    const previous = attempts.get(assignment)
    if (previous) revoke(assignment,previous.attempt,previous.window)
    const active = {attempt,window,used:new Set<string>()}
    attempts.set(assignment,active)
    return () => {
      if (attempts.get(assignment) !== active) return
      attempts.delete(assignment)
      revoke(assignment,attempt,window)
    }
  }
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 })

  function allowed(req: IncomingMessage, requireOrigin = true) {
    const { host, origin } = req.headers
    if (host !== '127.0.0.1:' + port && host !== 'localhost:' + port) return false
    return origin === 'http://' + host || (!requireOrigin && origin === undefined)
  }

  const server = createServer(async (req, res) => {
    const url = req.url ?? ''
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Content-Security-Policy', url === '/frame.html'
      ? "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob: data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts"
      : "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; frame-src 'self'; base-uri 'none'; frame-ancestors 'none'")
    function json(value: unknown, status = 200) {
      res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(value))
    }
    try {
      if (!allowed(req, req.method !== 'GET')) return json({ error: 'Bad host or origin' }, 403)
      if (req.method === 'GET') {
        const file = asset(url)
        if (!file) return json({ error: 'Asset unavailable' }, 404)
        return res.writeHead(200, { 'Content-Type': file.type }).end(file.data)
      }
      if (req.method !== 'POST' || !['/api/session','/api'].includes(url)) return json({ error:'Unavailable' }, 404)
      const input = await body(req)
      if (url === '/api/session') {
        const window = workspace.store.openWriter()
        clients.set(window, {updated: Date.now()})
        return json(sessionSchema.parse({ session, window, root: identity, name: basename(workspace.store.root) }))
      }
      const parsed = envelope.safeParse(input)
      if (!parsed.success) throw Error('Invalid request')
      const data = parsed.data
      const client = clients.get(data.window)
      if (!client || data.session !== session) return json({ error:'Session expired. Reload Space.' }, 403)
      client.updated = Date.now()
      const result = await execute(data.window, data.action, data.args, data.op)
      json({ result })
    } catch (error) {
      if (!res.headersSent) json({
        error: error instanceof Error ? error.message : 'Request failed',
        state: error instanceof WindowChanged ? error.state : undefined
      }, 400)
    }
  })

  async function execute(window: string, action: string, args: unknown, op?: string, assignment?: string, attempt?:string) {
    const authority = assignment && attempts.get(assignment)
    if (attempt && (!authority || authority.attempt !== attempt || authority.window !== window))
      throw Error('Assignment attempt unavailable')
    if (action === 'agent') {
      if (assignment) throw Error('Only the user can manage Codex assignments.')
      return assignments.handle(window,agentRequest.parse(args))
    }
    if (action === 'snapshot' && !assignment) {
      const result = workspace.execute(action,args,op,{window}) as object
      return {...result,agent:await assignments.handle(window,{action:'status'})}
    }
    if (action === 'invokeView') {
      if (!authority || !attempt || !op) throw Error('Active assignment invocation required')
      const client = clients.get(window)
      const request = catalog.invokeView.args.parse(args)
      if (client?.socket?.readyState !== WebSocket.OPEN || !client.state ||
          client.state.revision !== request.revision || !client.state.custom)
        throw Error('View unavailable. Inspect the window again.')
      const {instance,implementation,...state} = client.state.custom as Record<string,unknown>
      if (instance !== request.instance || typeof implementation !== 'string')
        throw Error('View instance changed')
      const binding = viewState.parse(state).actions.find(a => a.name === request.name)
      if (!binding || !isDeepStrictEqual(binding.args,request.args)) throw Error('Unknown or changed view action')
      const invocation = {instance,name:request.name,revision:request.revision}
      const token = JSON.stringify(invocation)
      if (authority.used.has(token)) throw Error('View action already invoked')
      const operation = viewOperation(binding)
      authority.used.add(token)
      if (operation.action === 'open')
        return dispatch(client,{action:'command',args:{...operation,revision:request.revision}},attempt)
      if (operation.action === 'restoreSettings')
        return dispatch(client,{action:'command',args:{action:'resetViewSettings',args:{},revision:request.revision}},attempt)
      if (operation.action === 'openDefault')
        return dispatch(client,{action:'command',args:catalog.command.args.parse({
          action:'view',args:{implementation},revision:request.revision
        })},attempt)
      if (operation.action === 'retryIndex') {
        await index.execute('retryIndex',{})
        return client.state
      }
      return workspace.execute(operation.action,operation.args,op,{window,assignment,attempt,invocation})
    }
    if (action === 'inspect' || action === 'command') {
      const client = clients.get(window)
      if (!client) throw Error('Window unavailable')
      const request = validate(action,args) as WindowRequest
      if (request.action === 'command' && request.args.action === 'pin') {
        const conversation = client.state?.conversation
        if (!client.state?.chat || typeof conversation !== 'string' || !/^[A-Za-z0-9_-]{1,160}$/.test(conversation)) throw Error('Open the destination chat first.')
        const state = await dispatch(client,request,attempt)
        if (!state.chat || state.conversation !== conversation) throw new WindowChanged('Conversation changed.',state)
        if (assignment && attempts.get(assignment) !== authority) throw Error('Assignment attempt unavailable')
        if (workspace.store.read('.space/chats/'+conversation+'.md'))
          await assignments.handle(window,{action:'pin',conversation,path:request.args.args.path})
        return state
      }
      return dispatch(client,request,attempt)
    }
    if (action === 'search' || action === 'links' || action === 'tasks' || action === 'retryIndex') {
      const client = clients.get(window)
      if (client) client.followsIndex = true
      const request = validate(action,args)
      if (request.action === 'tasks') {
        if (request.args.filters.folder) checkPath(request.args.filters.folder)
        if (request.args.note) checkPath(request.args.note)
      }
      const result = await index.execute(action,request.action === 'tasks' ? asQuery(request.args) : request.args)
      return catalog[action].result.parse(result)
    }
    return workspace.execute(action, args, op, { window, assignment, attempt })
  }

  server.on('upgrade', (req, socket, head) => {
    if (!allowed(req) || !req.url?.startsWith('/events?')) return socket.destroy()
    const params = new URLSearchParams(req.url.slice(8))
    const client = clients.get(params.get('window') ?? '')
    if (!client || client.socket || params.get('session') !== session) return socket.destroy()
    sockets.handleUpgrade(req, socket, head, ws => connect(client, ws,
      instance => workspace.revokeInstance(params.get('window')!,instance)))
  })
  workspace.notify = () => {
    for (const ws of sockets.clients) if (ws.readyState === WebSocket.OPEN)
      ws.send(JSON.stringify({ type:'refresh' }))
  }
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('Port unavailable')
  port = address.port
  const index = new SearchIndex(workspace.store.root, () => {
    for (const client of clients.values())
      if (client.followsIndex && client.socket?.readyState === WebSocket.OPEN)
        client.socket.send(JSON.stringify({type:'index'}))
  })
  workspace.indexUpdate = paths => index.update(paths)
  const assignments = new Assignments({
    workspace, activate:activateAttempt,
    invoke:toolServer(workspace,execute,(id,attempt,window) => {
      const active = attempts.get(id)
      return active?.attempt === attempt && active.window === window
    }),
    instructions:() => instructions(workspace.store),
    driver:driver ?? new (await import('./codex.ts')).Codex(),
    notify:() => {
      for (const ws of sockets.clients) if (ws.readyState === WebSocket.OPEN)
        ws.send(JSON.stringify({type:'agent'}))
    }
  })
  let closed = false
  const timer = setInterval(() => {
    for (const [id, client] of clients)
      if (!client.socket && Date.now() - client.updated > 600_000) {
        clients.delete(id)
        workspace.store.closeWriter(id)
      }
    workspace.poll()
  }, 1200)
  return {
    url: 'http://127.0.0.1:' + port, workspace, execute, index, activateAttempt,
    async close() {
      if (closed) return
      closed = true
      clearInterval(timer)
      await assignments.close()
      for (const ws of sockets.clients) ws.terminate()
      sockets.close()
      await index.close()
      await new Promise<void>(resolve => {
        server.close(() => resolve())
        server.closeAllConnections()
      })
      workspace.store.finishDrafts()
    }
  }
}
