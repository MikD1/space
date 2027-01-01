import { createHash } from 'node:crypto'
import { setImmediate } from 'node:timers/promises'
import { isUtf8 } from 'node:buffer'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { catalog, validate, type FileListArgs, type FileListResult, type FileStat, type WindowState } from '../shared/api.ts'
import { modelChoice } from '../shared/models.ts'
import { todayIn } from '../shared/tasks.ts'
import { checkAttachment, downloadArgs } from './attachments.ts'
import { downloadAttachment } from './download-attachment.ts'
import type { Invocation } from './hooks.ts'
import type { AgentCall } from './driver.ts'
import { allowed, checkPath, checkPermanent, within } from './files.ts'
import { incoming } from '../shared/incoming.ts'
import { cleanupArgs, cleanupInputs, markInput, processedInputs, usedCleanupOp } from './incoming.ts'
import type { Workspace } from './workspace.ts'
import { agentReadLimit, readData, type FileAccess } from './input-file.ts'
import { traceAction } from './context-trace.ts'

const key = z.string().regex(/^[A-Za-z0-9_-]{1,160}$/)
const input = z.strictObject({
  action:key,args:z.record(z.string(),z.unknown()),op:z.string().regex(/^[A-Za-z0-9_-]{1,96}$/).optional(),
  requested:z.boolean().optional()
})
const path = z.string().min(1).max(4096)
const offset = z.int().nonnegative().optional()
const privateActions = {
  actions:['List actions or get schemas by name',z.strictObject({names:z.array(key).min(1).optional()})],
  read:[catalog.read.description+' Max '+agentReadLimit+' bytes per range.',
    catalog.read.args.safeExtend({length:catalog.read.args.shape.length.unwrap().max(agentReadLimit).optional()})],
  downloadAttachment:['Cite source. Link change.paths[0] relative to note. Embed only PNG, JPEG, GIF, WebP, AVIF or BMP.',downloadArgs],
  ask:['Ask the user and wait',z.strictObject({question:z.string().trim().min(1).max(20000)})],
  transcript:['Read a chat by ID',z.strictObject({conversation:key})],
  pin:['Pin in original chat or unpin with null',z.strictObject({path:path.nullable()})],
  chatModel:['Set original chat model or use null for Chat defaults',
    z.strictObject({previous:modelChoice.nullable(),choice:modelChoice.nullable()})],
  cleanupIncoming:['Permanently delete processed copies only on user or skill instruction with requested=true. Verify all shared results first.',cleanupArgs],
  processed:['Mark a verified input revision done',z.strictObject({path,rev:key})],
  document:['Read chunks of UTF-8 or a PDF page (1-based). Cite Report.pdf#page=3',z.strictObject({
    path,rev:key,page:z.int().positive().optional(),cursor:offset
  })],
  batch:['Run up to 100 independent actions. Each mutation needs its own op. Check each result.',z.strictObject({items:z.array(input).min(1).max(100)})]
} as const

type Execute = (window:string,action:string,args:unknown,op?:string,assignment?:string,attempt?:string)=>Promise<unknown>

function completedOperation(id:string,op:string) {
  const full = id+':'+op
  // Keep paths and content revisions out of public operation IDs.
  return full.length <= 160 && !/[a-f0-9]{64}|\//i.test(op) ? full : createHash('sha256').update(full).digest('hex')
}

function report(error:unknown) {
  const message = error instanceof Error ? error.message : ''
  if (/^(Attachment download |File unavailable\. Check the path|Cannot read input|Incoming cleanup |Incoming is |Git does not exclude Incoming)/.test(message)) return message
  // Raw process, Git and filesystem diagnostics can include host paths.
  if (/^(Patch conflict|Cannot extract text|Cannot undo (?:deletion|move|edit) of |Cannot read Markdown: |Cannot verify links in |Expected |Unknown action|Invalid arguments|Stale revision|Input changed|Name already taken|Use read |Use the |Not a UTF-8 text file|Waiting for input\.$|Original conversation|Read the latest revision|Window |View |Folder inventory changed|Folder unavailable|Provide a stable op|Operation ID reused|Resolve the open draft|The note changed|The note moved)/.test(message))
    return message.slice(0,1200)
  return 'Action rejected. Check permissions, arguments and current state.'
}

const browserOnly = new Set(['confirm','agent','saveTabs','writeDraft','finishDraft','preview','editText','pasteImage'])
const agentActions = new Map<string,{description:string,mutation:boolean,args:z.ZodType}>(
  Object.entries(catalog).filter(([name]) => !browserOnly.has(name)))
for (const [name,[description,args]] of Object.entries(privateActions))
  agentActions.set(name,{description,args,mutation:['downloadAttachment','cleanupIncoming'].includes(name)})

// Window commands share a strict envelope. Describe it once and leave the
// action/args pairs in oneOf. Fall back if a variant changes the envelope.
function argumentSchema(args:z.ZodType) {
  const schema = z.toJSONSchema(args)
  if (args !== catalog.command.args || !schema.oneOf) return schema
  const variants = schema.oneOf.map(({properties={},...shape}) => {
    const {action,args,...rest} = properties
    return {common:{...shape,properties:{...rest,action:{},args:{}}},choice:{properties:{action,args}}}
  })
  const {common} = variants[0]
  if (!variants.every(v => isDeepStrictEqual(v.common,common))) return schema
  return {...schema,...common,oneOf:variants.map(v => v.choice)}
}

function discover(args:unknown) {
  const parsed = privateActions.actions[1].safeParse(args)
  if (!parsed.success) throw Error('Invalid arguments for actions')
  const {names} = parsed.data
  if (names && new Set(names).size !== names.length) throw Error('Invalid arguments for actions')
  return (names ?? [...agentActions.keys()]).map(name => {
    const item = agentActions.get(name)
    if (!item) throw Error('Unknown action')
    const entry = {name,description:item.description,requiresOperationId:item.mutation}
    return names ? {...entry,args:argumentSchema(item.args)} : entry
  })
}

async function document(workspace:Workspace,actor:FileAccess,args:unknown) {
  const {path,rev,page=1,cursor=0} = privateActions.document[1].parse(args)
  const {data} = readData(workspace.store,actor,{path,rev})
  let text:string, pages = 1
  if (/\.pdf$/i.test(path)) {
    const {getDocument} = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const task = getDocument({data:new Uint8Array(data),useSystemFonts:false,verbosity:0,stopAtErrors:true})
    try {
      const pdf = await task.promise
      pages = pdf.numPages
      const content = await (await pdf.getPage(page)).getTextContent()
      text = content.items.map(i => 'str' in i ? i.str+(i.hasEOL?'\n':' ') : '').join('').trim()
      if (!text) throw Error()
    } catch { throw Error('Cannot extract text from '+path+' page '+page+'. Check the file, page or need for OCR.') }
    finally {await task.destroy()}
  } else {
    if (page !== 1 || !isUtf8(data) || data.includes(0)) throw Error('Expected PDF or UTF-8 text')
    text = data.toString()
  }
  const end = cursor+16000
  return {path,rev,page,pages,text:text.slice(cursor,end),next:end<text.length ? end : undefined}
}

// The capability is a closure over the transport, not a model argument.
// Capture the attempt once, including across awaits and queued batch items.
export function toolServer(workspace:Workspace, execute:Execute,
  active:(id:string,attempt:string,window:string)=>boolean, download = downloadAttachment) {
  const downloads = new Set<string>()
  const cleaning = new Set<string>()
  const saving = new Set<string>()
  // A scratch path has meaning only for this attempt. Never persist one in a job.
  const scratchProgress = new WeakMap<Invocation['job'],Map<string,string>>()
  return async (request:AgentCall,invocation:Invocation) => {
    const {job,window} = invocation
    const {id,attempt,conversation} = job
    function current() {
      if (invocation.signal.aborted || !active(id,attempt,window)) throw Error('Assignment attempt unavailable')
    }
    // A concurrent question can start while a batch yields or a view is inspected.
    function ready() {
      current()
      if (job.status === 'waiting') throw Error('Waiting for input.')
    }
    const actor = {window,assignment:id,attempt,scratchRoot:invocation.scratchRoot,signal:invocation.signal,ready}
    const stat = (path:string) => workspace.execute('stat',{path},undefined,actor) as FileStat
    function inventory({folder='',recursive=true,cursor,limit=200}:FileListArgs) {
      const entries:{path:string,rev:string}[] = []
      const done = new Map<string,string>()
      if (within(folder,'/scratch')) {
        for (const [path,rev] of scratchProgress.get(job) ?? []) done.set(path,rev)
        let next:FileListResult['next']
        do {
          const page = workspace.execute('files',{folder,recursive,cursor:next},undefined,actor) as FileListResult
          for (const {path} of page.items) {
            try { entries.push(stat(path).ref) }
            catch { entries.push({path,rev:'unreadable'}) }
          }
          for (const {path} of page.errors) entries.push({path,rev:'unreadable'})
          next = page.next
        } while (next)
      } else {
        if (folder) {
          checkPath(folder)
          if (workspace.store.revision(folder) !== 'dir') throw Error('Folder unavailable')
        }
        for (const record of job.processed ?? []) done.set(record.path,record.rev)
        if (!folder || incoming(folder)) {
          for (const record of processedInputs(workspace.store,id)) done.set(record.path,record.rev)
        }
        const skipped:string[] = []
        const tree = workspace.store.tree(false,skipped)
        for (const path of skipped) tree.push({path,dir:false,rev:'unreadable'})
        const prefix = folder ? folder+'/' : ''
        for (const {path,dir,rev} of tree) {
          if (!dir && allowed(path) && path.startsWith(prefix) && (recursive || !path.includes('/',prefix.length)))
            entries.push({path,rev})
        }
      }
      const inventory = createHash('sha256').update(JSON.stringify([attempt,folder,recursive,entries])).digest('hex')
      if (cursor && (cursor.inventory !== inventory || cursor.at >= entries.length))
        throw Error('Folder inventory changed. Restart the listing and check processed revisions.')
      const at = cursor?.at ?? 0
      const items = entries.slice(at,at+limit).map(({path,rev}) =>
        ({path,rev,processed:rev === done.get(path),unreadable:rev === 'unreadable'}))
      return {items,total:entries.length,next:at+limit<entries.length ? {at:at+limit,inventory} : undefined}
    }
    const call = (action:string,args:object,op?:string) => {
      ready()
      return execute(window,action,args,op,id,attempt)
    }
    async function run(item:AgentCall,inside=false):Promise<unknown> {
      const result = await perform(item,inside)
      traceAction(attempt,item)
      return result
    }
    async function perform(item:AgentCall,inside:boolean):Promise<unknown> {
      ready()
      const {action,args,op,requested} = input.parse(item)
      if (browserOnly.has(action)) throw Error('User action required')
      if (op && action !== 'cleanupIncoming' && agentActions.get(action)?.mutation && usedCleanupOp(workspace.store,id,op))
        throw Error('Operation ID reused with different arguments')
      switch (action) {
        case 'actions': return discover(args)
        case 'cleanupIncoming': {
          if (!op) throw Error('Provide a stable op for this change.')
          if (!requested) throw Error('Expected requested=true for cleanup instructed by the user or a workspace skill.')
          if (workspace.history.findOp(completedOperation(id,op)) || downloads.has(completedOperation(id,op)))
            throw Error('Operation ID reused with different arguments')
          if (cleaning.has(id)) throw Error('Incoming cleanup in progress.')
          if (saving.has(id)) throw Error('Incoming cleanup must wait for the pending save.')
          cleaning.add(id)
          try { return await cleanupInputs(workspace,id,op,cleanupArgs.parse(args),ready) }
          finally { cleaning.delete(id) }
        }
        case 'downloadAttachment': {
          if (!op) throw Error('Provide a stable op for this change.')
          const parsed = downloadArgs.safeParse(args)
          if (!parsed.success)
            throw Error('Invalid arguments for downloadAttachment. Use a URL and a short filename with an extension and no folder.')
          const {url,name} = parsed.data
          const operation = completedOperation(id,op)
          const attachment = workspace.prepareAttachmentDownload(operation,{window,assignment:id,attempt},url,name)
          if (attachment.change) return {change:attachment.change}
          const month = todayIn(invocation.timezone).slice(0,7)
          if (downloads.has(operation) || downloads.size >= 4)
            throw Error('Attachment download busy. Wait for pending downloads and retry with the same op.')
          downloads.add(operation)
          try {
            const {data,mediaType} = await download(url,invocation.signal)
            ready()
            checkAttachment(name,data,mediaType)
            return attachment.save(month,data)
          } finally { downloads.delete(operation) }
        }
        case 'ask': return invocation.ask(privateActions.ask[1].parse(args).question)
        case 'transcript': return invocation.chat(privateActions.transcript[1].parse(args).conversation)
        case 'chatModel': {
          if (!conversation) throw Error('Original conversation required.')
          const {previous,choice} = privateActions.chatModel[1].parse(args)
          invocation.chatModel(previous,choice)
          return {choice}
        }
        case 'pin': {
          const {path} = privateActions.pin[1].parse(args)
          if (path !== null) checkPermanent(path)
          if (!conversation || path !== null && (!/\.md$/i.test(path) || /\.view\.md$/i.test(path) ||
              !Buffer.isBuffer(workspace.store.read(path)))) throw Error('Choose an existing note in Chat.')
          invocation.pin(path)
          return {path}
        }
        case 'processed': {
          const record = privateActions.processed[1].parse(args)
          if (record.path.startsWith('/scratch/')) {
            if (stat(record.path).ref.rev !== record.rev) throw Error('Input changed. Check this file again.')
            const progress = scratchProgress.get(job) ?? new Map<string,string>()
            progress.set(record.path,record.rev)
            scratchProgress.set(job,progress)
            return record
          }
          checkPath(record.path)
          if (incoming(record.path)) return markInput(workspace.store,id,record)
          if (!/^[a-f0-9]{64}$/.test(record.rev) || workspace.store.revision(record.path) !== record.rev)
            throw Error('Input changed. Check this file again.')
          job.processed = [...(job.processed ?? []).filter(i => i.path !== record.path),record]
          return record
        }
        case 'document': return document(workspace,actor,args)
        case 'batch': {
          if (inside) throw Error('Nested batches are unavailable')
          const results:unknown[] = []
          for (const child of privateActions.batch[1].parse(args).items) {
            await setImmediate()
            current()
            try { results.push({op:child.op,result:await run(child,true)}) }
            catch (e) { results.push({op:child.op,error:report(e)}) }
          }
          return results
        }
      }
      const parsed = validate(action,args)
      if (parsed.action === 'files' && parsed.args.inventory) return inventory(parsed.args)
      if (parsed.action === 'stat' || parsed.action === 'read' || parsed.action === 'files')
        return workspace.execute(parsed.action,parsed.args,undefined,actor)
      if (parsed.action === 'create' || parsed.action === 'replace') {
        if (!op) throw Error('Provide a stable op for this change.')
        if (cleaning.has(id)) throw Error('Incoming cleanup in progress.')
        if (saving.has(id)) throw Error('Expected the previous save to finish. Retry with the same op.')
        saving.add(id)
        try { return await workspace.execute(parsed.action,parsed.args,completedOperation(id,op),actor) }
        finally { saving.delete(id) }
      }
      if (parsed.action === 'command' || parsed.action === 'invokeView') {
        const state = await call('inspect',{}) as WindowState
        if (conversation && (!state.chat || state.conversation !== conversation))
          throw Error('Original conversation is hidden. Leave the window unchanged.')
        if (parsed.args.revision !== state.revision) return {error:'Window changed. Inspect it again.',state}
        if (parsed.action === 'command' && parsed.args.action === 'open') {
          const tabs = state.tabs as {edit?:boolean}[]
          if (tabs?.[Number(state.active)]?.edit && parsed.args.args.newTab && parsed.args.args.background === undefined)
            parsed.args.args.background = true
        }
      }
      if (!catalog[parsed.action].mutation) {
        try { return await call(parsed.action,parsed.args) }
        catch (e) {
          if (parsed.action === 'command' && e instanceof Error && 'state' in e)
            return {error:e.message,state:e.state}
          throw e
        }
      }
      if (!op) throw Error('Provide a stable op for this change.')
      return call(parsed.action,parsed.args,completedOperation(id,op))
    }
    try {
      const result = await run(request)
      current()
      return result
    } catch (e) {
      if (e instanceof Error && e.message === report(e)) e.name = 'SpaceFeedback'
      throw e
    }
  }
}
