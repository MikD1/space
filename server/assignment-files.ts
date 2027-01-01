import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { context, messagePhase, type Chat, type ChatHeader, type ChatMessage, type Context, type Job } from '../shared/agent.ts'
import { modelChoice, requireChoice, sameChoice, type ModelChoice } from '../shared/models.ts'
import type { Edit } from '../shared/model.ts'
import { readTranscript, writeTranscript } from '../shared/search.ts'
import { completedAssignment, type CompletedAssignment } from './completion.ts'
import { checkPermanent } from './files.ts'
import { rev, type InitialCheckpoint } from './store.ts'
import type { Workspace } from './workspace.ts'
import { finishIncoming } from './incoming.ts'

const key = z.string().regex(/^[A-Za-z0-9_-]{1,160}$/)
const message = z.looseObject({
  id:key, role:z.enum(['user','assistant']), text:z.string(), assignment:key.optional(), quote:context.shape.quote,
  phase:messagePhase.optional(), question:z.literal(true).optional(), startsGroup:z.literal(true).optional()
})
const chat = z.looseObject({
  id:key, title:z.string(), pin:context.shape.pin, messages:z.array(message)
})
type ChatFile = {base:string,chat:Chat}
const invalidChoice = 'Invalid conversation settings. Choose a model in Chat or use Chat defaults.'
const record = completedAssignment.extend({
  status:z.enum(['running','waiting','interrupted','stopped','failed']),
  context:context.optional()
})
const stream = z.object({
  ...completedAssignment.pick({hash:true,attempt:true,changes:true,unsolicited:true,processed:true}).shape,
  base:z.string(), partial:z.string(), progress:z.string(),
  stream:z.array(z.strictObject({
    id:key,role:z.literal('assistant'),assignment:key,text:z.string(),
    phase:messagePhase.optional(),startsGroup:z.literal(true).optional()
  })).optional(),
  context:context.optional(), overlay:z.array(message).optional()
})
export type Assignment = {
  job:Job, hash:string, base:string, context?:Context, overlay?:ChatMessage[]
}
const bytes = (data:unknown) => Buffer.from(JSON.stringify(data,null,2) + '\n')
const chatPath = (id:string) => '.space/chats/' + key.parse(id) + '.md'
const assignmentPath = (id:string) => '.space/assignments/' + key.parse(id) + '.json'

export class AssignmentFiles {
  private workspace: Workspace
  private headers = new Map<string,{rev:string,header:ChatHeader}>()

  constructor(workspace:Workspace) { this.workspace = workspace }

  private read(id:string, title?:string):ChatFile {
    const data = this.workspace.store.read(chatPath(id))
    if (data === null && title) return {base:'absent', chat:{id,title,messages:[]} as Chat}
    if (!Buffer.isBuffer(data)) throw Error('Conversation unavailable')
    const value = chat.parse(readTranscript(data.toString()))
    if (value.id !== id) throw Error('Conversation ID mismatch')
    delete value.codexError
    return {base:rev(data), chat:value as Chat}
  }

  // Keep a malformed external choice intact on unrelated writes. Only expose
  // a fixed warning to readers, who can still see the conversation and reset.
  chat(id:string) {
    const {chat} = this.read(id)
    if (chat.codex !== undefined && !modelChoice.safeParse(chat.codex).success) {
      delete chat.codex
      chat.codexError = invalidChoice
    }
    return chat
  }

  prepareChat(id:string, title?:string, draft?:ModelChoice) {
    const file = this.read(id,title)
    if (draft) {
      if (file.base !== 'absent') throw Error('This conversation already exists. Change the model in Chat.')
      file.chat.codex = draft
    }
    if (file.chat.codex !== undefined && !modelChoice.safeParse(file.chat.codex).success)
      throw Error(invalidChoice)
    return file
  }

  list() {
    const result: ChatHeader[] = []
    for (const {path,rev} of this.workspace.store.tree()) {
      const id = /^\.space\/chats\/([\w-]{1,160})\.md$/.exec(path)?.[1]
      if (!id) continue
      try {
        let cached = this.headers.get(id)
        if (cached?.rev !== rev) {
          const {title,pin,codex,codexError,messages} = this.chat(id)
          const last = messages.findLast(m => m.role === 'user' || m.phase !== 'commentary')
          const preview = last?.text.slice(0,256).toWellFormed()
          cached = {rev,header:{id,title,pin,preview,codex,codexError}}
          this.headers.set(id,cached)
        }
        result.push(cached.header)
      } catch { /* An invalid external transcript must not hide valid conversations. */ }
    }
    return result
  }

  private commit(edits:Edit[], completion?:CompletedAssignment, initial?:InitialCheckpoint) {
    const paths = edits.map(edit => edit.path)
    const id = randomUUID()
    this.workspace.store.commit({
      id, op:id, hash:id, time:new Date().toISOString(), origin:'Space',
      action:'conversation', paths, hidden:true
    },edits,completion,initial)
    try { this.workspace.indexUpdate(paths) }
    catch { this.workspace.store.warning = 'Saved. Search will catch up when indexing resumes.' }
  }

  private pinTarget(path:string) {
    checkPermanent(path)
    if (!/\.md$/i.test(path) || /\.view\.md$/i.test(path) || !Buffer.isBuffer(this.workspace.store.read(path)))
      throw Error('Choose an existing Markdown note')
    return path
  }

  pin(id:string, path:string|null) {
    const {chat,base} = this.read(id)
    chat.pin = path === null ? undefined : this.pinTarget(path)
    this.commit([{path:chatPath(id),base,data:Buffer.from(writeTranscript(chat))}])
  }

  chatModel(id:string, previous:ModelChoice|null, choice:ModelChoice|null) {
    const {chat,base} = this.read(id)
    const current = modelChoice.safeParse(chat.codex).data
    if (!sameChoice(current,previous)) throw Error('Stale revision for Chat. Review the current selection.')
    if (choice) requireChoice(this.workspace.models,choice)
    if (sameChoice(current,choice) && (current || chat.codex === undefined)) return
    if (choice) chat.codex = choice
    else delete chat.codex
    this.commit([{path:chatPath(id),base,data:Buffer.from(writeTranscript(chat))}])
  }

  // An MCP question can publish an item before App Server finishes it.
  // Only amend the same message if its published draft remains intact.
  reconcile(id:string, draft:ChatMessage, text:string, phase:ChatMessage['phase']) {
    if (draft.text === text && draft.phase === phase) return false
    const {chat,base} = this.read(id)
    const saved = chat.messages.find(m => m.id === draft.id)
    if (!saved || saved.role !== 'assistant' || saved.question || saved.assignment !== draft.assignment ||
        saved.text !== draft.text || saved.phase !== draft.phase) return false
    saved.text = text
    saved.phase = phase
    this.commit([{path:chatPath(id),base,data:Buffer.from(writeTranscript(chat))}])
    return true
  }

  // Never publish one-off exchanges, runtime errors or uncommitted deltas.
  private checkpointData(entry:Assignment) {
    const {job,base,hash,overlay} = entry
    const {attempt,changes,unsolicited,processed,progress,partial,question} = job
    return bytes({
      hash,base,attempt,changes,unsolicited,processed,progress,partial,stream:job.stream,question,
      overlay,context:overlay ? entry.context : undefined
    })
  }

  checkpoint(entry:Assignment) {
    this.workspace.store.localJob(entry.job.id,this.checkpointData(entry))
  }

  private clear(id:string) {
    try { this.workspace.store.localJob(id,null) }
    catch { this.workspace.store.warning ||= 'Assignment saved. Local stream cleanup is pending.' }
  }

  // Commit a turn boundary and any transcript edits together. Always append to
  // the latest revision, which may contain a repaired citation or a new pin.
  save(entry:Assignment, update:Partial<Job>, message?:ChatMessage, prepared?:ChatFile) {
    const next = {...entry.job, ...update}
    const {id,attempt,conversation,time,status,changes,unsolicited,processed} = next
    const fields = {id,attempt,conversation,time,changes,unsolicited,processed,hash:entry.hash}
    const completion:CompletedAssignment|undefined = status === 'done' ? {...fields,status} : undefined
    const metadata = completion ? null : bytes({...fields,status,context:conversation ? entry.context : undefined})
    const edits: Edit[] = [{path:assignmentPath(id),base:entry.base,data:metadata}]
    let overlay = entry.overlay
    let initial: InitialCheckpoint|undefined
    if (entry.base === 'absent' && this.workspace.store.localJob(id))
      throw Error('A local checkpoint already exists for this assignment.')
    if (conversation && (next.stream?.length || message)) {
      const {chat,base} = prepared ?? this.read(conversation)
      if (base === 'absent' && entry.context?.pin) chat.pin = this.pinTarget(entry.context.pin)
      for (const output of next.stream ?? []) {
        // A question echoed just before ask should be visible exactly once.
        if (message?.question && output === next.stream?.at(-1) && output.text === message.text) message.id = output.id
        else chat.messages.push(output)
      }
      next.stream = undefined
      if (message) chat.messages.push(message)
      edits.push({path:chatPath(conversation),base,data:Buffer.from(writeTranscript(chat))})
    } else if (overlay && status !== 'done') {
      if (message) overlay = [...overlay,message]
      // The local prompt must exist before publishing the assignment.
      const data = this.checkpointData({...entry,job:next,overlay,base:rev(metadata)})
      if (entry.base === 'absent') initial = {id,data}
      else this.workspace.store.localJob(id,data)
    }
    this.commit(edits,completion,initial)
    entry.base = rev(metadata)
    Object.assign(entry.job,next)
    entry.overlay = overlay
    if (status === 'done') entry.context = entry.overlay = undefined
    if (status === 'done') {
      try { finishIncoming(this.workspace.store,id) }
      catch { this.workspace.store.warning ||= 'Check the local Incoming records for assignment ' + id }
    }
    if (status === 'done' || conversation && status !== 'running' && status !== 'waiting') this.clear(id)
  }

  completed() {
    const entries = new Map<string,Assignment>()
    for (const {hash,...saved} of this.workspace.history.completions()) {
      const job:Job = {...saved,partial:'',progress:'Completed'}
      entries.set(job.id,{job,hash,base:'absent'})
    }
    // A crash after publication may leave a local checkpoint. Check only
    // outstanding streams, regardless of how many requests have completed.
    const {store} = this.workspace
    if (entries.size) {
      try {
        for (const id of store.localJobIds())
          if (entries.has(id) && store.read(assignmentPath(id)) === null) this.clear(id)
        for (const id of store.localIncomingIds())
          if (entries.has(id) && store.read(assignmentPath(id)) === null) finishIncoming(store,id)
      } catch { store.warning ||= 'Could not check for leftover assignment streams.' }
    }
    return entries
  }

  load(path:string): Assignment {
    const data = this.workspace.store.read(path)
    if (!Buffer.isBuffer(data)) throw Error('Assignment unavailable')
    const {hash,context,...saved} = record.parse(JSON.parse(data.toString()))
    if (path !== assignmentPath(saved.id)) throw Error('Assignment ID mismatch')
    const job:Job = {...saved,partial:'',progress:saved.status}
    const entry:Assignment = {job,hash,context,base:rev(data)}
    try {
      const local = this.workspace.store.localJob(job.id)
      if (!local) return entry
      const state = stream.parse(JSON.parse(local.toString()))
      if (state.hash === hash) {
        if (!job.conversation) {
          entry.overlay = state.overlay
          entry.context = state.context
        }
        // A crash between publishing a transcript and clearing the local
        // stream cannot append the same partial reply twice.
        if (state.base === entry.base && state.attempt === job.attempt) {
          const {changes,unsolicited,processed,partial,progress,stream} = state
          Object.assign(job,{changes,unsolicited,processed,partial,progress,stream})
        }
      }
    } catch { this.workspace.store.warning = 'Unreadable local stream for assignment ' + job.id }
    return entry
  }
}
