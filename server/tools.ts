import { createHash } from 'node:crypto'
import { setImmediate } from 'node:timers/promises'
import { isUtf8 } from 'node:buffer'
import { z } from 'zod'
import { catalog, validate, type WindowState } from '../shared/api.ts'
import { modelChoice } from '../shared/models.ts'
import { todayIn } from '../shared/tasks.ts'
import { imageType } from './agent-images.ts'
import { downloadImage } from './download-image.ts'
import type { Invocation } from './hooks.ts'
import type { AgentCall } from './driver.ts'
import { allowed, checkPath, within } from './files.ts'
import type { Workspace } from './workspace.ts'
import { traceAction } from './context-trace.ts'
import { rev } from './store.ts'

const key = z.string().regex(/^[A-Za-z0-9_-]{1,160}$/)
const input = z.strictObject({
  action:key,args:z.record(z.string(),z.unknown()),op:z.string().regex(/^[A-Za-z0-9_-]{1,96}$/).optional(),
  requested:z.boolean().optional()
})
const path = z.string().min(1).max(4096)
const offset = z.int().nonnegative().optional()
const privateActions = {
  actions:['List actions or pass names for argument schemas',z.strictObject({names:z.array(key).min(1).optional()})],
  downloadImage:['Save a requested public image as a local attachment. Embed the saved change.paths[0] relative to the note and cite the source.',
    z.strictObject({
      url:z.string().min(1).max(4096).describe('Direct public HTTPS image URL without secrets or private data. PNG, JPEG, GIF or WebP up to 20 MiB. No redirects.'),
      name:z.string().trim().min(1).max(120).regex(/^[\p{L}\p{N}_-][\p{L}\p{N}\p{M} _-]*$/u)
        .describe('Filename without folder or extension, e.g. Dune-2021. Letters, digits, spaces, underscores and hyphens.')
    })],
  ask:['Ask the user a clarification and wait',z.strictObject({question:z.string().trim().min(1).max(20000)})],
  transcript:['Read a Space conversation by ID',z.strictObject({conversation:key})],
  pin:['Pin a note in the original chat or pass null to unpin',z.strictObject({path:path.nullable()})],
  chatModel:['Change the original chat model from its previous pair to a new pair or null for Chat defaults',
    z.strictObject({previous:modelChoice.nullable(),choice:modelChoice.nullable()})],
  enumerate:['Walk every file under a folder with revisions and completion status',
    z.strictObject({folder:z.string().max(4096),cursor:z.strictObject({at:z.int().nonnegative(),inventory:key}).optional()})],
  processed:['Mark an input completed at a verified revision',z.strictObject({path,rev:key})],
  document:['Read a PDF page (1-based) or UTF-8 original in chunks. PDF links use Report.pdf#page=3',z.strictObject({
    path,base:key,page:z.int().positive().optional(),cursor:offset
  })],
  batch:['Run up to 100 independent actions. Each mutation needs its own stable op. Results and errors are per item.',z.strictObject({items:z.array(input).min(1).max(100)})]
} as const

type Execute = (window:string,action:string,args:unknown,op?:string,assignment?:string,attempt?:string)=>Promise<unknown>

function completedOperation(id:string,op:string) {
  const full = id+':'+op
  return full.length <= 160 ? full : createHash('sha256').update(full).digest('hex')
}

function report(error:unknown) {
  const message = error instanceof Error ? error.message : ''
  if (message.startsWith('Image download ')) return message
  // Raw process, Git and filesystem diagnostics can include host paths.
  if (/^(Patch conflict|Cannot extract text|Cannot undo deletion of |Expected |Unknown action|Invalid arguments|Stale revision|Input changed|Name already taken|Use the |Waiting for input\.$|Original conversation|Read the latest revision|Window |View |Folder inventory changed|Folder unavailable|Provide a stable op|Operation ID reused|Resolve the open draft|The note changed|The note moved)/.test(message))
    return message.slice(0,1200)
  return 'Action rejected. Check permissions, arguments and current state.'
}

const browserOnly = new Set(['confirm','agent','saveTabs','writeDraft','finishDraft'])
const agentActions = new Map<string,{description:string,mutation:boolean,args:z.ZodType}>(
  Object.entries(catalog).filter(([name]) => !browserOnly.has(name)))
for (const [name,[description,args]] of Object.entries(privateActions))
  agentActions.set(name,{description,args,mutation:name === 'downloadImage'})

function discover(args:unknown) {
  const parsed = privateActions.actions[1].safeParse(args)
  if (!parsed.success) throw Error('Invalid arguments for actions')
  const {names} = parsed.data
  if (names && new Set(names).size !== names.length) throw Error('Invalid arguments for actions')
  return (names ?? [...agentActions.keys()]).map(name => {
    const item = agentActions.get(name)
    if (!item) throw Error('Unknown action')
    const entry = {name,description:item.description,requiresOperationId:item.mutation}
    return names ? {...entry,args:z.toJSONSchema(item.args)} : entry
  })
}

async function document(workspace:Workspace,args:unknown) {
  const {path,base,page=1,cursor=0} = privateActions.document[1].parse(args)
  checkPath(path)
  const data = workspace.store.read(path)
  if (!Buffer.isBuffer(data) || rev(data) !== base) throw Error('Read the latest revision of '+path)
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
  return {path,rev:base,page,pages,text:text.slice(cursor,end),next:end<text.length ? end : undefined}
}

// The capability is a closure over the transport, not a model argument.
// Capture the attempt once, including across awaits and queued batch items.
export function toolServer(workspace:Workspace, execute:Execute,
  active:(id:string,attempt:string,window:string)=>boolean, download = downloadImage) {
  const downloads = new Set<string>()
  return async (request:AgentCall,invocation:Invocation) => {
    const {job,window} = invocation
    const {id,attempt,conversation} = job
    function current() {
      if (!active(id,attempt,window)) throw Error('Assignment attempt unavailable')
    }
    // A concurrent question can start while a batch yields or a view is inspected.
    function ready() {
      current()
      if (job.status === 'waiting') throw Error('Waiting for input.')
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
      const {action,args,op} = input.parse(item)
      if (browserOnly.has(action)) throw Error('User action required')
      switch (action) {
        case 'actions': return discover(args)
        case 'downloadImage': {
          if (!op) throw Error('Provide a stable op for this change.')
          const parsed = privateActions.downloadImage[1].safeParse(args)
          if (!parsed.success || Buffer.byteLength(parsed.data.name) > 250)
            throw Error('Invalid arguments for downloadImage. Use a URL and a short filename without folder or extension.')
          const {url,name} = parsed.data
          const operation = completedOperation(id,op)
          const upload = workspace.prepareImageDownload(operation,{window,assignment:id,attempt},url,name)
          if (upload.change) return {change:upload.change}
          const month = todayIn(invocation.timezone).slice(0,7)
          if (downloads.has(operation) || downloads.size >= 4)
            throw Error('Image download busy. Wait for pending downloads and retry with the same op.')
          downloads.add(operation)
          try {
            const data = await download(url,invocation.signal)
            ready()
            let ext:string
            try { ext = imageType(data) }
            catch { throw Error('Image download was not a supported image.') }
            return upload.save('.space/attachments/'+month+'/'+name+'.'+ext,data)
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
          if (path !== null) checkPath(path)
          if (!conversation || path !== null && (!/\.md$/i.test(path) || /\.view\.md$/i.test(path) ||
              !Buffer.isBuffer(workspace.store.read(path)))) throw Error('Choose an existing note in Chat.')
          invocation.pin(path)
          return {path}
        }
        case 'enumerate': {
          const {folder,cursor} = privateActions.enumerate[1].parse(args)
          if (folder) {
            checkPath(folder)
            if (workspace.store.revision(folder) !== 'dir') throw Error('Folder unavailable')
          }
          const done = new Map(job.processed?.map(row => [row.path,row.rev]))
          const all = workspace.store.tree(true).filter(entry => !entry.dir && allowed(entry.path) &&
            (!folder || within(entry.path,folder)))
          const inventory = createHash('sha256').update(JSON.stringify([attempt,folder,all])).digest('hex')
          if (cursor && cursor.inventory !== inventory)
            throw Error('Folder inventory changed. Restart enumeration and check processed revisions.')
          const at = cursor?.at ?? 0
          const items = all.slice(at,at+200).map(({path,rev}) =>
            ({path,rev,processed:rev === done.get(path),unreadable:rev === 'unreadable'}))
          return {items,total:all.length,next:at+200<all.length ? {at:at+200,inventory} : undefined}
        }
        case 'processed': {
          const record = privateActions.processed[1].parse(args)
          checkPath(record.path)
          const data = workspace.store.read(record.path)
          if (!Buffer.isBuffer(data) || rev(data) !== record.rev) throw Error('Input changed. Check this file again.')
          job.processed = [...(job.processed ?? []).filter(i => i.path !== record.path),record]
          return record
        }
        case 'document': return document(workspace,args)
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
