import { createHash, randomUUID } from 'node:crypto'
import type { AgentRequest, AgentState, Chat, ChatMessage, Job } from '../shared/agent.ts'
import type { Row } from '../shared/model.ts'
import { defaultChoice, requireChoice, type ModelChoice } from '../shared/models.ts'
import type { Hooks } from './hooks.ts'
import type { AgentCall, AgentItem } from './driver.ts'
import { AssignmentFiles, type Assignment } from './assignment-files.ts'
import { contextTrace } from './context-trace.ts'
import { corePath, workspaceGuidance } from './guidance.ts'
import { modelSettings } from './files.ts'

type Send = Extract<AgentRequest,{action:'send'}>
type Response = Extract<AgentRequest,{action:'approve'|'answer'}>
type Run = {
  entry:Assignment, window:string, controller:AbortController, revoke:()=>void, codex?:ModelChoice,
  pending?:PromiseWithResolvers<string|boolean>, timer?:NodeJS.Timeout,
  items:Map<string|undefined,ChatMessage>, startsGroup:boolean
}
const interrupted = 'Interrupted. Review the completed work before retrying.'
const stale = 'This assignment attempt is no longer active.'
const errorText = (error:unknown) => error instanceof Error ? error.message : 'Codex unavailable.'
const message = (assignment:string,role:ChatMessage['role'],text:string):ChatMessage =>
  ({id:randomUUID(),assignment,role,text})

// Only the matching receipt can collapse the diff. A batch may mix user
// requests with suggestions and may have failed or omitted individual items.
function requestedChanges(request:AgentCall, result:unknown):string[] {
  const {items} = request.args
  if (request.action === 'batch' && Array.isArray(items) && Array.isArray(result))
    return items.flatMap((item,i) => requestedChanges(item,result[i]?.result))
  const id = (result as {change?:Row}|undefined)?.change?.id
  return request.requested && id ? [id] : []
}

// A turn belongs to the service. Browser connections only start, observe and
// control it. An attempt's callbacks lose their authority as soon as it ends.
export class Assignments {
  private hooks:Hooks
  private files:AssignmentFiles
  private entries:Map<string,Assignment>
  private active = new Map<string,Run>()
  private drivers = new Set<Promise<void>>()
  private connected = false
  private connecting?:Promise<void>
  private error?:string
  private closed = false

  constructor(hooks:Hooks) {
    this.hooks = hooks
    this.files = new AssignmentFiles(hooks.workspace)
    this.entries = this.files.completed()
    for (const {path} of hooks.workspace.store.tree()) {
      if (!/^\.space\/assignments\/[\w-]{1,160}\.json$/.test(path)) continue
      try {
        const entry = this.files.load(path)
        if (this.entries.has(entry.job.id)) throw Error('Assignment already completed')
        this.entries.set(entry.job.id,entry)
        if (['running','waiting'].includes(entry.job.status)) this.finish(entry,'interrupted',interrupted)
      } catch {
        this.error = 'Could not recover ' + path + '. Check the assignment and local stream.'
      }
    }
  }

  private refresh(job:Job, changes = this.hooks.workspace.history.rows(true).filter(row => row.assignment === job.id)) {
    // Committed operations may outlive both a lost tool reply and the process.
    // Unknown edits must show their exact details until explicitly classified.
    const expanded = new Set(job.unsolicited)
    const requested = new Set(job.changes.filter(id => !expanded.has(id)))
    job.changes = changes.reverse().map(row => row.id)
    job.unsolicited = job.changes.filter(id => !requested.has(id))
    return changes
  }

  private state():AgentState {
    const rows = Map.groupBy(this.hooks.workspace.history.rows(true),row => row.assignment)
    const jobs = [...this.entries.values()].map(({job}) => {
      this.refresh(job,rows.get(job.id) ?? [])
      return structuredClone(job)
    }).sort((a,b) => b.time.localeCompare(a.time))
    const recent = new Map(jobs.filter(j => j.conversation).reverse().map(j => [j.conversation,j.time]))
    const chats = this.files.list().sort((a,b) => (recent.get(b.id) ?? '').localeCompare(recent.get(a.id) ?? ''))
    return {connected:this.connected,error:this.error,models:this.hooks.workspace.models,chats,jobs}
  }

  private async connect() {
    try {
      const {driver,workspace} = this.hooks
      const models = await driver.connect(workspace.store.root)
      if (models && !models.length) throw Error('No Codex models available. Check your account and reconnect.')
      workspace.models = models ?? []
      this.connected = true
      this.error = undefined
    } catch (error) {
      this.connected = false
      this.hooks.workspace.models = []
      this.error = errorText(error)
    } finally { this.hooks.notify() }
  }

  async handle(window:string, request:AgentRequest):Promise<AgentState|Chat> {
    if (this.closed) throw Error('Assignment service is closed.')
    switch (request.action) {
      case 'status': break
      case 'connect':
        this.connecting ??= this.connect().finally(() => { this.connecting = undefined })
        await this.connecting
        break
      case 'chat': return this.files.chat(request.conversation)
      case 'chatModel':
        this.files.chatModel(request.conversation,request.previous,request.choice)
        this.hooks.notify()
        break
      case 'pin':
        this.files.pin(request.conversation,request.path)
        this.hooks.notify()
        break
      case 'send': this.send(window,request); break
      default: {
        const entry = this.entries.get(request.id)
        if (!entry || entry.job.attempt !== request.attempt) throw Error(stale)
        if (request.action === 'retry') {
          if (!['interrupted','stopped','failed'].includes(entry.job.status))
            throw Error('Only stopped, failed or interrupted assignments can be retried.')
          if (!entry.context || !(entry.job.conversation || entry.overlay?.length))
            throw Error('The original request is unavailable. Send a new request.')
          this.start(window,{...entry,job:{...entry.job,attempt:randomUUID(),partial:''}})
          break
        }
        const run = this.active.get(request.id)
        if (!run) throw Error(stale)
        if (request.action === 'stop') this.end(run,'stopped','Stopped')
        else this.respond(run,request)
      }
    }
    return this.state()
  }

  private send(window:string, input:Send) {
    const {id,conversation,text,context,codex} = input
    // Hash only explicit send arguments. Defaults can change before a lost
    // acknowledgment is retried and older receipts have no model field.
    const args = codex ? [conversation,text,context,codex] : [conversation,text,context]
    const hash = createHash('sha256').update(JSON.stringify(args)).digest('hex')
    const prior = this.entries.get(id)
    if (prior) {
      if (hash !== prior.hash) throw Error('Assignment ID reused with a different request.')
      return
    }
    const job:Job = {
      id,attempt:randomUUID(),conversation,status:'running',progress:'Working',partial:'',
      time:new Date().toISOString(),changes:[],unsolicited:[]
    }
    const first = {...message(id,'user',text),quote:context.quote}
    if (codex && !conversation) throw Error('Choose the Search Space model in Settings.')
    this.start(window,{job,hash,base:'absent',context:structuredClone(context),overlay:conversation ? undefined : []},first,codex)
  }

  private resolveChoice(scope:'chat'|'overlay', override?:ModelChoice) {
    const {models,store} = this.hooks.workspace
    if (override) return requireChoice(models,override)
    const settings = modelSettings(store)
    if (settings.error && (!settings.invalidScope || settings.invalidScope === scope)) throw Error(settings.error)
    const choice = settings[scope] ?? defaultChoice(models)
    if (choice) return requireChoice(models,choice)
    if (models.length) throw Error('No default Codex model. Choose a model in Settings.')
  }

  private start(window:string, entry:Assignment, first?:ChatMessage, draft?:ModelChoice) {
    if (!this.connected) throw Error('Connect Codex first.')
    const {job} = entry
    if (job.conversation && [...this.active.values()].some(r => r.entry.job.conversation === job.conversation))
      throw Error('This conversation already has work in progress.')
    const rows = this.refresh(job)
    const title = first?.text.replace(/\s+/gu,' ').slice(0,80).toWellFormed()
    const prepared = job.conversation ? this.files.prepareChat(job.conversation,title,draft) : undefined
    const codex = this.resolveChoice(prepared ? 'chat' : 'overlay',prepared?.chat.codex)
    this.files.save(entry,{status:'running',progress:'Working'},first,prepared)
    this.entries.set(job.id,entry)
    const run:Run = {
      entry,window,codex,items:new Map(),startsGroup:!first,
      controller:new AbortController(),revoke:this.hooks.activate(job.id,job.attempt,window)
    }
    this.active.set(job.id,run)
    this.hooks.notify()
    const task = this.execute(run,rows,!first).finally(() => this.drivers.delete(task))
    this.drivers.add(task)
  }

  private prompt(entry:Assignment, changes:Row[], retry:boolean) {
    const {job,overlay,context} = entry
    const chat = job.conversation ? this.files.chat(job.conversation) : undefined
    const messages = chat?.messages ?? overlay!
    const original = messages.find(m => m.assignment === job.id && m.role === 'user')
    if (!original) throw Error('Original request is missing from this conversation.')
    const completed = changes.map(({id,op,action,paths,currentPaths,state}) => ({
      id,op:op.startsWith(job.id + ':') ? op.slice(job.id.length+1) : op,
      action,paths,currentPaths,state
    }))
    const {instructions,skills} = workspaceGuidance(this.hooks.workspace.store)
    const mode = chat ? 'chat' : 'search'
    if (contextTrace.hasSubscribers) contextTrace.publish({
      assignment:job.id,attempt:job.attempt,mode,retry,core:corePath,
      instructions:instructions?.path,skills:skills.map(skill => skill.path),
      messages:messages.length,completed:completed.length,processed:job.processed?.length ?? 0
    })
    return JSON.stringify({
      assignment:job.id,conversation:job.conversation,mode,retry,instructions,skills,
      context:{...context,quote:original.quote,pin:chat ? chat.pin : context?.pin},
      messages,completed,processed:job.processed ?? []
    })
  }

  private live(run:Run) { return this.active.get(run.entry.job.id) === run }

  private async execute(run:Run, changes:Row[], retry:boolean) {
    try {
      const {attempt} = run.entry.job
      await this.hooks.driver.run({
        root:this.hooks.workspace.store.root,prompt:this.prompt(run.entry,changes,retry),
        signal:run.controller.signal,codex:run.codex,
        observed:event => {
          if (contextTrace.hasSubscribers && event !== 'stream' && event !== 'interrupted')
            contextTrace.publish({attempt,tool:event})
        },
        delta:(text,item) => this.stream(run,text,item),
        completed:(text,item) => this.stream(run,text,item,true),
        progress:(progress,phase) => {
          if (!this.live(run) || run.pending) return
          const {job} = run.entry
          job.progress = job.conversation && phase === 'commentary' ? 'Working' : progress
          this.schedule(run)
        },
        call:request => this.invoke(run,request)
      })
      if (run.pending) throw Error('Codex ended while waiting for input.')
      this.end(run,'done','Completed')
    } catch (error) {
      if (!this.live(run)) return
      if (error instanceof Error && error.name === 'Disconnected') {
        this.connected = false
        this.hooks.workspace.models = []
        this.error = errorText(error)
      }
      this.end(run,'failed',errorText(error))
    }
  }

  private stream(run:Run, text:string, item?:AgentItem, completed=false) {
    if (!this.live(run)) return
    const {job} = run.entry
    if (!job.conversation) {
      const first = !job.partial
      // The completed text can add a source link. Keep other items (including
      // generated image previews) intact when replacing the streamed draft.
      const current = run.items.get(item?.id)
      if (completed) {
        if (!current || current.text === text) return
        current.text = text
      } else if (current) current.text += text
      else run.items.set(item?.id,message(job.id,'assistant',text))
      job.partial = [...run.items.values()].map(part => part.text).join('')
      this.schedule(run,first)
      return
    }

    // Keep provider IDs private to the attempt. The public ID stays the same
    // from the first chunk through the checkpoint and the saved transcript.
    const current = run.items.get(item?.id)
    if (completed) {
      if (!current) return
      run.items.delete(item?.id)
      const phase = item?.phase ?? current.phase
      if (!job.stream?.includes(current)) {
        if (this.files.reconcile(job.conversation,current,text,phase)) this.hooks.notify()
        return
      }
      if (!run.pending && job.stream.at(-1) === current && phase === 'commentary' && phase !== current.phase)
        job.progress = 'Working'
      current.text = text
      if (phase) current.phase = phase
      if (!text) job.stream = job.stream.filter(m => m !== current)
    } else if (current) {
      if (!job.stream?.includes(current)) return
      current.text += text
      if (item?.phase) current.phase = item.phase
    } else {
      if (!text) return
      if (item) run.items.delete(undefined)
      const output = message(job.id,'assistant',text)
      if (run.startsGroup) output.startsGroup = true
      run.startsGroup = false
      if (item?.phase) output.phase = item.phase
      run.items.set(item?.id,output)
      job.stream ??= []
      job.stream.push(output)
    }
    this.schedule(run,!current || completed)
  }

  private schedule(run:Run, immediate=false) {
    // Checkpoint item boundaries immediately. Coalesce bursts of deltas.
    if (run.timer && !immediate) return
    clearTimeout(run.timer)
    this.checkpoint(run)
    run.timer = setTimeout(() => {
      run.timer = undefined
      if (this.live(run)) this.checkpoint(run)
    },120)
  }

  private checkpoint(run:Run) {
    try {
      this.files.checkpoint(run.entry)
      this.hooks.notify()
    } catch { this.end(run,'failed','Could not save Codex progress. Check the workspace.') }
  }

  private async invoke(run:Run, request:AgentCall) {
    if (!this.live(run)) throw Error(stale)
    const {job} = run.entry
    if (run.pending) throw Error('Waiting for input.')
    const prior = new Set(job.changes)
    const result = await this.hooks.invoke(request,{
      job, window:run.window,
      ask:question => this.wait(run,{question}) as Promise<string>,
      confirm:deletion => this.wait(run,{deletion}) as Promise<boolean>,
      chat:id => {
        if (!this.live(run)) throw Error(stale)
        return this.files.chat(id)
      },
      chatModel:(previous,choice) => {
        if (!this.live(run)) throw Error(stale)
        if (!job.conversation) throw Error('Original conversation required.')
        this.files.chatModel(job.conversation,previous,choice)
        this.hooks.notify()
      },
      pin:path => {
        if (!this.live(run)) throw Error(stale)
        if (!job.conversation) throw Error('Pin a destination from Chat.')
        this.files.pin(job.conversation,path)
        this.hooks.notify()
      }
    })
    if (!this.live(run)) throw Error(stale)
    this.refresh(job)
    const requested = new Set(requestedChanges(request,result))
    job.unsolicited = job.unsolicited.filter(id => prior.has(id) || !requested.has(id))
    this.checkpoint(run)
    return result
  }

  private wait(run:Run, fields:Pick<Job,'question'|'deletion'>) {
    if (!this.live(run)) throw Error(stale)
    if (run.pending || !fields.deletion && !fields.question?.trim()) throw Error('Invalid input request.')
    const {job} = run.entry
    this.refresh(job)
    this.files.save(run.entry,{...fields,questionId:fields.question ? randomUUID() : undefined,status:'waiting',progress:'Waiting for input'},
      fields.question ? {...message(job.id,'assistant',fields.question),question:true} : undefined)
    if (job.conversation) run.items.delete(undefined)
    run.pending = Promise.withResolvers<string|boolean>()
    this.checkpoint(run)
    return run.pending.promise
  }

  private respond(run:Run, request:Response) {
    const {job} = run.entry
    const pending = run.pending
    if (!pending || job.status !== 'waiting') throw Error('No input is pending.')
    if (request.action === 'approve' ? request.token !== job.deletion?.token : !job.question || job.questionId !== request.questionId)
      throw Error('The pending request changed.')
    this.files.save(run.entry,{status:'running',progress:'Working',question:undefined,questionId:undefined,deletion:undefined},
      request.action === 'answer' ? message(job.id,'user',request.text) : undefined)
    if (job.conversation) run.items.delete(undefined)
    if (request.action === 'approve') run.startsGroup = true
    run.pending = undefined
    pending.resolve(request.action === 'answer' ? request.text : request.allow)
    this.hooks.notify()
  }

  private end(run:Run, status:'done'|'stopped'|'failed'|'interrupted', progress:string) {
    if (!this.live(run)) return
    this.active.delete(run.entry.job.id)
    run.revoke()
    clearTimeout(run.timer)
    run.pending?.reject(Error(stale))
    if (status !== 'done') run.controller.abort()
    this.finish(run.entry,status,progress)
    this.hooks.notify()
  }

  private finish(entry:Assignment, status:Job['status'], progress:string) {
    const update = {status,progress,question:undefined,questionId:undefined,deletion:undefined}
    try {
      this.refresh(entry.job)
      this.files.save(entry,update)
    } catch {
      Object.assign(entry.job,update,{status:'failed',progress:'Could not save the final state. Check workspace recovery.'})
      try { this.files.checkpoint(entry) } catch { /* The last durable checkpoint still allows recovery. */ }
    }
  }

  async close() {
    this.closed = true
    for (const run of this.active.values()) this.end(run,'interrupted',interrupted)
    await Promise.all([...this.drivers,this.connecting])
  }
}
