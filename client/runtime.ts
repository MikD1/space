import './fonts.ts'
import { createUI } from '../sdk/ui.ts'
import { createData, type Refresh } from '../sdk/watch.ts'
import css from '../sdk/theme.css?raw'
import type { ViewContext, ViewState } from '../shared/bridge.ts'
import type { Source } from '../shared/views.ts'

// Bundled as an IIFE. Only the public API is installed on the global object.
// Capture native operations before any workspace markup can run.
const channel = new MessageChannel()
const send = channel.port1.postMessage.bind(channel.port1)
const later = window.setTimeout.bind(window)
const stringify = JSON.stringify
const NativePromise = Promise
const NativeError = Error
const phase = Function.prototype.call.bind(Object.getOwnPropertyDescriptor(Event.prototype,'eventPhase')!.get!)
const timestamp = Function.prototype.call.bind(Object.getOwnPropertyDescriptor(Event.prototype,'timeStamp')!.get!)
const data = Function.prototype.call.bind(Object.getOwnPropertyDescriptor(MessageEvent.prototype,'data')!.get!)
const cancel = Function.prototype.call.bind(Event.prototype.preventDefault)
const keyName = Function.prototype.call.bind(Object.getOwnPropertyDescriptor(KeyboardEvent.prototype,'key')!.get!)
const repeat = Function.prototype.call.bind(Object.getOwnPropertyDescriptor(KeyboardEvent.prototype,'repeat')!.get!)
const keyModifier = Function.prototype.call.bind(KeyboardEvent.prototype.getModifierState)
const pointerModifier = Function.prototype.call.bind(MouseEvent.prototype.getModifierState)
const listeners = new Set<(changes:Refresh) => void>()
const drafts = new Set<() => void>()
const pending = new Map<number,{resolve:(value:unknown)=>void, reject:(error:Error)=>void}>()
let state: ViewState, context: ViewContext, serial = 0, publication = 0, closed = false
let input: Event | undefined, inputVersion = 0, keyboard = false, consumedKey = false, consumedAt = -1
let openInTab = false

// CSP covers fetch, sockets and subresources. Disable peer connections, which
// can initiate traffic outside those browser request paths.
for (const key of ['RTCPeerConnection','webkitRTCPeerConnection'])
  Object.defineProperty(window,key,{value:undefined,configurable:false,writable:false})

window.addEventListener('pointerdown', event => {
  if (event.isTrusted) consumedKey = false
},true)
for (const type of ['click','keydown','drop']) {
  window.addEventListener(type, event => {
    if (!event.isTrusted) return
    keyboard = type === 'keydown'
    if (keyboard) {
      consumedKey = repeat(event)
      // The window cannot receive keyboard events from inside an isolated frame.
      const key = keyName(event)
      const search = (key === 'k' || key === 'K') && (keyModifier(event,'Control') || keyModifier(event,'Meta'))
      const navigate = (key === 'ArrowLeft' || key === 'ArrowRight') && keyModifier(event,'Alt')
      if (search || navigate) {
        input = undefined
        cancel(event)
        if (!consumedKey) send({type:'shortcut',name:search ? 'search' : key === 'ArrowLeft' ? 'back' : 'forward'})
        consumedKey = true
        return
      }
    }
    if (type === 'drop') consumedKey = false
    inputVersion = publication
    const modifier = keyboard ? keyModifier : pointerModifier
    openInTab = modifier(event,'Control') || modifier(event,'Meta')
    // A label can also forward the same trusted click to its input.
    input = consumedKey || timestamp(event) === consumedAt ? undefined : event
  },true)
}

function call(type: 'query'|'publish'|'invoke', name: string, value?: unknown, newTab = false) {
  return new NativePromise<unknown>((resolve,reject) => {
    if (closed) throw new NativeError('The view was closed.')
    if (typeof name !== 'string') throw new NativeError('Expected an action name.')
    const payload = stringify(value)
    const id = ++serial
    if (type === 'publish') publication = id
    pending.set(id,{resolve,reject})
    send({type,id,name,payload,publication,newTab})
  })
}

async function invoke(event: Event, name: string) {
  // A retained event no longer has a dispatch phase. A proxy or a fabricated
  // object never has the identity seen by the native capture listener.
  if (!input || input !== event || !event.isTrusted || !phase(event))
    throw new NativeError('A current click, keyboard command or drop is required.')
  input = undefined
  consumedAt = timestamp(event)
  // Suppress a second activation (e.g. Enter turning into a button click).
  if (keyboard) {
    consumedKey = true
    cancel(event)
  }
  reportScroll()
  if (inputVersion !== publication) throw new NativeError('The view changed during input.')
  return call('invoke',name,undefined,openInTab)
}

function reportScroll() {
  send({type:'scroll',y:window.scrollY})
}

function trackScroll(top: number) {
  window.addEventListener('scroll',reportScroll,{passive:true})
  if (!top) return
  // Async views can grow over multiple renders. Stop restoring as soon as the
  // previous position is reachable or the user takes over.
  const controls = new AbortController()
  const observer = new ResizeObserver(() => {
    window.scrollTo({top,behavior:'instant'})
    if (Math.abs(window.scrollY - top) < 1) stop()
  })
  function stop() {
    observer.disconnect()
    controls.abort()
  }
  for (const type of ['pointerdown','wheel','touchstart','keydown'])
    window.addEventListener(type,stop,{signal:controls.signal,capture:true,passive:true})
  observer.observe(document.documentElement)
  observer.observe(document.body)
}

function start(source: Source, initial: ViewState, scroll: number) {
  state = initial
  trackScroll(scroll)
  let actionsVersion = 0
  const style = document.createElement('style')
  style.textContent = css + '\n' + source.css
  document.head.append(style)
  const root = getComputedStyle(document.documentElement)
  const tokens = ['ink','subtle','dim','line','hover','blue','wash','focus','paper','space','font']
  const theme = Object.fromEntries(tokens.map(key => [key,root.getPropertyValue('--' + key).trim()]))
  function subscribe(callback:(changes:Refresh)=>void) {
    listeners.add(callback)
    return () => listeners.delete(callback)
  }
  const api = {
    version:1, theme,
    get name() { return context.name },
    get viewName() { return context.viewName },
    get builtIn() { return context.builtIn },
    get saved() { return context.saved },
    get opened() { return context.opened },
    get settings() { return state.settings },
    get selection() { return state.selection },
    get filters() { return state.filters },
    query: (name:string, args:object = {}) => call('query',name,args),
    async publish(update:Partial<ViewState>) {
      if (update.actions) actionsVersion++
      state = await call('publish','',update) as ViewState
    },
    invoke,
    subscribe(callback: () => void) {
      return subscribe(() => callback())
    }
  }
  const helpers = createData(api.query,subscribe)
  function holdDraft(disable:()=>void) {
    drafts.add(disable)
    if (drafts.size === 1) send({type:'editing',payload:true})
    return () => {
      if (drafts.delete(disable) && !drafts.size) send({type:'editing',payload:false})
    }
  }
  const ui = createUI(api,() => closed ? -1 : actionsVersion,holdDraft,listener => subscribe(({paths,reset}) => {
    if (reset || paths.length) listener(reset ? undefined : new Set(paths))
  }))
  Object.defineProperty(window,'Space',{value:Object.freeze(Object.assign(api,helpers,{ui}))})
  document.body.innerHTML = source.html
  const script = document.createElement('script')
  script.textContent = source.js
  document.body.append(script)
  send({type:'ready'})
}

function close() {
  if (closed) return
  closed = true
  send({type:'close'})
  listeners.clear()
  for (const disable of drafts) disable()
  drafts.clear()
  for (const request of pending.values()) request.reject(new NativeError('The view was closed.'))
  pending.clear()
}

window.addEventListener('pagehide',close)
window.addEventListener('error', event => {
  if (event.message) {
    event.preventDefault()
    send({type:'failed',payload:event.message})
  }
})

// User callbacks must never run with a MessagePort as window.event.target.
// Even the data getter is captured so a replaced prototype cannot see the port.
channel.port1.onmessage = event => {
  const message = data(event)
  later(() => {
    if (closed) return
    switch (message.type) {
      case 'start':
        context = message.context
        return start(message.source,message.state,message.scroll)
      case 'close': return close()
      case 'refresh':
        context = message.context
        for (const callback of [...listeners]) callback(message.changes)
        return
      case 'response': {
        const request = pending.get(message.id)
        if (!request) return
        pending.delete(message.id)
        if (message.error) request.reject(new NativeError(message.error))
        else request.resolve(message.result)
      }
    }
  },0)
}
parent.postMessage('space-runtime',location.origin,[channel.port2])
