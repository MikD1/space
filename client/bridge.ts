import { validate } from '../shared/api.ts'
import { ordinaryNote, viewOperation, viewState, type Binding, type ViewContext, type ViewState } from '../shared/bridge.ts'
import type { Source } from '../shared/views.ts'
import { viewUpdates } from './view-updates.ts'

type Host = {
  current: () => boolean
  snapshot: () => Parameters<typeof viewUpdates>[0]
  context: () => ViewContext
  shortcut: (command:'search'|'back'|'forward') => void
  initialScroll?: number
  scroll?: (y:number) => void
  publish: (state: ViewState) => void
  editing: (active:boolean) => void
  query: (action: string, args: object) => Promise<unknown>
  perform: (operation: ReturnType<typeof viewOperation>,
    alive: () => boolean, newTab: boolean) => Promise<unknown>
  failed: (message: string) => void
}

function query(host: Host, name: string, args: unknown, observe:(action:string,args:object)=>void) {
  const request = validate(name,args)
  switch (request.action) {
    case 'read': ordinaryNote(request.args.path); break
    case 'search':
      if (request.args.scope && request.args.scope !== 'notes') throw Error('Only note search is available.')
      request.args.scope = 'notes'
      break
    case 'sources': case 'files': case 'links': case 'tasks': case 'csv': case 'attachment': break
    default: throw Error('Unsupported view query.')
  }
  observe(request.action,request.args)
  return host.query(request.action,request.args)
}

const used = new WeakSet<HTMLIFrameElement>()
const limit = 1024 * 1024
const oversized = (value:string) => value.length > limit || new TextEncoder().encode(value).length > limit

export function connectFrame(frame: HTMLIFrameElement, source: Source, initial: ViewState, host: Host) {
  if (used.has(frame)) throw Error('A replacement view needs a new frame.')
  let state = {...initial, actions:[] as Binding[]}
  if (oversized(JSON.stringify(state))) throw Error('View state is too large.')
  let bindings = new Map<string,ReturnType<typeof viewOperation>>()
  let closed = false, loaded = false, latest = 0, version = 0
  let channel: MessagePort | undefined
  const alive = () => !closed && frame.isConnected && host.current()
  const updates = viewUpdates(host.snapshot())
  const timeout = setTimeout(() => fail('The view did not start.'),10000)

  function close() {
    if (closed) return
    closed = true
    clearTimeout(timeout)
    window.removeEventListener('message',connect)
    frame.removeEventListener('load',load)
    channel?.postMessage({type:'close'})
    channel?.close()
    bindings.clear()
  }
  function fail(message: string) {
    const report = alive()
    close()
    if (report) host.failed(message)
  }
  function load() {
    if (loaded) fail('The view navigated away from its runtime.')
    loaded = true
  }

  // The host keeps the exact operation, including its revision. An invocation
  // selects it by name and publication ID, never by supplying a new payload.
  function publish(id: number, patch: unknown) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw Error('Expected view state.')
    const next = viewState.safeParse({...state,...patch})
    if (!next.success) throw Error('Invalid view state or action declarations.')
    if (oversized(JSON.stringify(next.data))) throw Error('View state is too large.')
    const operations = new Map(next.data.actions.map(item => [item.name,viewOperation(item)]))
    state = next.data
    bindings = operations
    version = id
    host.publish(state)
    return {settings:state.settings, selection:state.selection, filters:state.filters}
  }

  async function receive(event: MessageEvent) {
    if (!alive()) return close()
    const {type,id,name,payload,publication,newTab,y} = event.data
    if (type === 'ready') return clearTimeout(timeout)
    if (type === 'editing') return host.editing(payload === true)
    if (type === 'shortcut' && (name === 'search' || name === 'back' || name === 'forward'))
      return host.shortcut(name)
    if (type === 'scroll' && Number.isFinite(y)) return host.scroll?.(Math.max(0,y))
    if (type === 'failed') return fail(String(payload).slice(0,512))
    if (type === 'close') return fail('The view disconnected.')
    if (!Number.isSafeInteger(id) || id <= latest) return
    latest = id
    let result, error
    try {
      if (type === 'invoke') {
        const operation = bindings.get(name)
        if (publication !== version || !operation) throw Error('View action unavailable. Refresh the view.')
        result = await host.perform(operation,alive,operation.action === 'open' && newTab === true)
      } else {
        if (typeof payload !== 'string' || oversized(payload)) throw Error('Invalid or oversized view request.')
        if (type === 'query') result = await query(host,name,JSON.parse(payload),updates.observe)
        else if (type === 'publish') result = publish(id,JSON.parse(payload))
        else throw Error('Unsupported view request.')
      }
    } catch (e) { error = e instanceof Error ? e.message : 'View request failed.' }
    if (alive()) channel?.postMessage({type:'response',id,result,error})
  }

  // Accept one port from the fresh opaque document. Remove the ambient
  // listener before sharing the first byte of workspace-authored code.
  function connect(event: MessageEvent) {
    if (event.source !== frame.contentWindow || event.origin !== 'null' ||
      event.data !== 'space-runtime' || event.ports.length !== 1) return
    if (!alive()) return close()
    used.add(frame)
    window.removeEventListener('message',connect)
    channel = event.ports[0]
    channel.onmessage = receive
    channel.postMessage({type:'start',source,state,context:host.context(),scroll:host.initialScroll})
  }
  window.addEventListener('message',connect)
  frame.addEventListener('load',load)
  frame.sandbox.value = 'allow-scripts'
  frame.src = '/frame.html'
  return {
    close,
    refresh() {
      if (alive()) channel?.postMessage({type:'refresh',context:host.context(),changes:updates.changes(host.snapshot())})
    }
  }
}
