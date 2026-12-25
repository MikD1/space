import type { AgentRequest, AgentState, Chat, Context, Job } from '../shared/agent.ts'
import type { ModelChoice } from '../shared/models.ts'
import type { SearchHit } from '../shared/search.ts'
import type { SpaceWindow } from './window.ts'

type Send = Extract<AgentRequest,{action:'send'}>
export type Prompt = {
  quote?:Context['quote'], mentions?:Map<string,string>, pending?:Send
  selection?:[number,number]
}
type Draft = Prompt & {text:string,scroll?:number,pin?:string,codex?:ModelChoice}
export type Overlay = Prompt & {
  query:string,group?:'All'|'Commands'|'Notes'|'Chats'|'Views',cursor?:number,selected?:number
}
type Match = Extract<SearchHit,{kind:'chat'}>
export type Results = {overlay:Overlay,hits:Match[],index:number}

export const setupLabel = 'Set up with Codex'
export const pending = (job:Job) => job.status === 'waiting' || job.status === 'running'
export const attention = (jobs:Job[]) =>
  jobs.find(j => j.status === 'waiting') ?? jobs.find(j => j.status === 'running') ??
  jobs.find(j => j.status === 'interrupted')

export class Agent {
  private app:SpaceWindow
  private drafts = new Map<string,Draft>()
  answers = new Map<string,string>()
  private refreshing = false
  private queued = false
  private generation = 0
  state:AgentState = {connected:false,chats:[],jobs:[]}
  id:string = crypto.randomUUID()
  browsing = false
  target?:{message?:string,assignment?:string,results?:Results}
  overlayJob?:string
  unsentOverlay?:Overlay
  private lastOverlay?:string
  busy = false
  error = ''

  constructor(app:SpaceWindow) {
    this.app = app
    try { this.lastOverlay = sessionStorage.getItem('space:last-overlay') ?? undefined }
    catch { /* Private browsing. */ }
  }

  get draft() {
    if (!this.drafts.has(this.id)) this.drafts.set(this.id,{text:''})
    return this.drafts.get(this.id)!
  }
  get current() { return this.state.chats.find(c => c.id === this.id) }
  get unsent() {
    const ids = new Set(this.state.chats.map(c => c.id))
    return [...this.drafts].filter(([id,draft]) => draft.text.trim() && !ids.has(id))
  }
  get pin() { return this.current ? this.current.pin : this.draft.pin }
  get codex() { return this.current ? this.current.codex : this.draft.codex }
  get chats() { return this.state.jobs.filter(j => j.conversation) }
  get overlays() { return this.state.jobs.filter(j => !j.conversation) }
  get failedOverlay() { return this.overlays.find(j => j.status === 'failed' && j.id === this.lastOverlay)?.id }
  get active() { return this.chats.find(j => j.conversation === this.id && pending(j)) }

  // Local drafts and quoted text never enter the window inspection payload.
  quote(prompt:Prompt) {
    const {page,draft} = this.app
    if (!page?.selection || !draft || prompt.selection === page.selection) return
    prompt.selection = page.selection
    const [from,to] = page.selection.toSorted((a,b) => a-b)
    const text = draft.text.slice(from,to)
    if (text.trim()) prompt.quote = {path:draft.path,text,rev:draft.rev,from,to}
  }

  follow(moved:(path:string)=>string) {
    for (const draft of this.drafts.values()) {
      if (draft.pin) draft.pin = moved(draft.pin)
    }
    for (const prompt of new Set([...this.drafts.values(), this.app.overlay, this.unsentOverlay])) {
      if (prompt?.quote) prompt.quote.path = moved(prompt.quote.path)
      prompt?.mentions?.forEach((path,label) => prompt.mentions!.set(label,moved(path)))
    }
  }

  show(id:string, target?:Agent['target']) {
    this.browsing = false
    this.id = id
    this.target = target
    this.app.overlay = undefined
    this.app.panel('chat',true)
  }

  setup() {
    const text = 'Help me set up this workspace.'
    const previous = this.unsent.find(([,d]) => d.text === text && !d.pending && !d.pin && !d.quote && !d.codex)
    const id = previous?.[0] ?? crypto.randomUUID()
    // Opening setup from Search Space should not quote a pre-existing selection.
    this.drafts.set(id,{text,selection:this.app.page?.selection})
    this.show(id)
  }

  toggle() {
    const job = attention(this.chats)
    if (job?.conversation) this.show(job.conversation,{assignment:job.id})
    else this.app.panel('chat',true)
  }

  match(results:Results) {
    const {conversation,message} = results.hits[results.index]
    this.show(conversation,{message,results})
  }

  async transcript(id:string) {
    return this.app.link.call<Chat>('agent',{action:'chat',conversation:id})
  }

  // A burst of streamed updates needs only one outstanding status request.
  async refresh() {
    if (this.refreshing) { this.queued = true; return }
    this.refreshing = true
    try {
      do {
        this.queued = false
        const generation = this.generation
        const state = await this.app.link.call<AgentState>('agent',{action:'status'})
        if (generation === this.generation) {
          this.state = state
          this.app.changed()
        }
      } while (this.queued)
    } catch (e) {
      this.error = String(e)
      this.app.changed()
    } finally { this.refreshing = false }
  }

  async request(request:Exclude<AgentRequest,{action:'chat'}>) {
    if (!this.app.link.connected) throw Error('Wait for Space to reconnect.')
    const state = await this.app.link.call<AgentState>('agent',request)
    this.generation++
    this.state = state
    this.app.changed()
    // A turn can finish before the send acknowledgment reaches the browser.
    if (request.action !== 'connect' && request.action !== 'status') void this.refresh()
    return state
  }

  async pinTo(path:string|null) {
    if (this.current) await this.request({action:'pin',conversation:this.id,path})
    else {
      this.draft.pin = path ?? undefined
      this.app.changed()
    }
  }

  async chatModel(choice:ModelChoice|null) {
    if (this.current) await this.request({action:'chatModel',conversation:this.id,previous:this.current.codex ?? null,choice})
    else {
      this.draft.codex = choice ?? undefined
      this.app.changed()
    }
  }

  async run(work:()=>Promise<unknown>) {
    if (this.busy) return
    this.busy = true
    this.error = ''
    this.app.changed()
    try { await work() }
    catch (e) { this.error = e instanceof Error ? e.message : String(e) }
    finally { this.busy = false; this.app.changed() }
  }

  // Keep Retry reachable after a reload without saving the prompt or reply.
  rememberOverlay(id?:string) {
    this.lastOverlay = id
    try {
      if (id) sessionStorage.setItem('space:last-overlay',id)
      else sessionStorage.removeItem('space:last-overlay')
    } catch { /* The in-memory selection still works. */ }
  }

  send(overlay?:Overlay) {
    const draft = this.draft
    const prompt = overlay ?? draft
    const text = (overlay ? overlay.query : draft.text).trim()
    if (!text || this.busy || (!overlay && (!this.state.connected || this.active))) return
    const page = this.app.document
    const context:Context = structuredClone({
      path:page?.path,settings:page?.live?.settings ?? page?.custom?.settings ?? page?.settings,
      selection:page?.live?.selection,filters:page?.live?.filters,
      timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,
      quote:prompt.quote,pin:overlay ? undefined : this.pin,
      mentions:[...new Set([...(prompt.mentions ?? [])].filter(([label]) => text.includes(label)).map(([,path]) => path))]
    })
    const conversation = overlay ? undefined : this.id
    const previous = prompt.pending
    // Keep an uncertain send's identity even if the draft's model changed.
    // The service owns the model of an existing conversation.
    const same = previous?.text === text && JSON.stringify(previous.context) === JSON.stringify(context)
    const codex = !overlay && !this.current ? draft.codex : undefined
    const request:Send = {action:'send',id:same ? previous.id : crypto.randomUUID(),conversation,text,context,codex}
    void this.run(async () => {
      // The user may need to leave Search Space to fix a choice in Settings.
      // Keep the entire unsent request in this window until it's accepted.
      prompt.pending = request
      if (overlay) this.unsentOverlay = overlay
      if (!this.state.connected) {
        const state = await this.request({action:'connect'})
        if (!state.connected) throw Error(state.error || 'Connect Codex first.')
      }
      if (overlay) this.overlayJob = request.id
      else { delete draft.scroll; this.target = undefined }
      try {
        await this.request(request)
      } catch (e) {
        // Recover an accepted send after a lost response. Never replay it here.
        const state = await this.request({action:'status'})
        if (!state.jobs.some(job => job.id === request.id)) throw e
      }
      if (overlay) this.rememberOverlay(request.id)
      if (text === (overlay ? overlay.query : draft.text).trim()) {
        if (!overlay) { draft.text = ''; delete draft.codex }
        delete prompt.quote
        delete prompt.mentions
      }
      delete prompt.pending
      if (overlay === this.unsentOverlay) delete this.unsentOverlay
    })
  }
}
