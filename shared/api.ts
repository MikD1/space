import type { AgentState } from './agent.ts'
import { z } from 'zod'
import { linksArgs, linksResult, searchArgs, searchResult, tasksResult, coverage, resultPage } from './search.ts'
import { taskQuery, taskEdit } from './tasks.ts'
import { csvColumnLimit, csvPath } from './csv.ts'
import { csvLinkPath } from './csv-links.ts'
import { customView, implementation, source, settings, viewIcon } from './views.ts'
import type { Entry, Move, Row } from './model.ts'
import { agentModel, modelChoice } from './models.ts'

const key = z.string().min(1).max(160)
const path = z.string().min(1).max(4096)
const empty = z.strictObject({})
const target = z.strictObject({ path })
const base = z.strictObject({ path, base: key })
const size = z.int().nonnegative()
const entry = z.object({ path, dir: z.boolean(), rev: key,
  size:size.optional(), mtimeMs:z.number().optional(), unavailable:z.boolean().optional() })
const fileRev = z.string().regex(/^[a-f0-9]{64}$/)
const ref = target.extend({rev:fileRev})
const fileItem = target.extend({rev:key})
export type FileRef = z.infer<typeof ref>
const cursor = z.strictObject({at:size,inventory:key})
const fileListArgs = z.strictObject({
  folder:z.string().max(4096).optional(),
  recursive:z.boolean().optional(), cursor:cursor.optional(),limit:z.int().min(1).max(200).optional(),
  inventory:z.boolean().optional().describe('Include revisions and progress.')
})
const fileList = z.strictObject({
  items:z.array(z.strictObject({
    path, name:path, extension:z.string(),
    type:z.enum(['image','pdf','note','csv','other']), size, mtimeMs:z.number()
  })),
  errors:z.array(z.strictObject({path:z.string().max(4096),message:z.string()})),next:cursor.optional()
})
const fileStat = z.strictObject({ref,size,mtimeMs:z.number()})
const readArgs = target.extend({
  rev:fileRev.optional(), as:z.enum(['text','bytes']).optional(),
  offset:size.optional(), length:z.int().positive().max(256*1024).optional()
}).refine(a => (a.as === 'bytes' || a.offset === undefined && a.length === undefined)
  && (!a.offset || a.rev !== undefined))
const textResult = z.strictObject({ref,size,text:z.string()})
const bytesResult = z.strictObject({ref,size,offset:size,base64:z.string(),next:size.optional()})
const fileSource = z.union([ref,z.strictObject({text:z.string().refine(value=>value.isWellFormed())}),z.strictObject({base64:z.base64()})])
const contents = {
  from:fileSource, inputs:z.array(ref).optional().describe('For /scratch/ output, supply all original refs or [] if independent. Omit otherwise.')
}
function checkInputs({from,inputs}:{from:FileSource,inputs?:FileRef[]}) {
  if (!('path' in from && from.path.startsWith('/scratch/'))) return inputs === undefined
  return inputs !== undefined && new Set(inputs.map(input=>input.path)).size === inputs.length
}
const createArgs = target.extend(contents).refine(checkInputs)
const replaceArgs = ref.extend(contents).refine(checkInputs)
export type FileListArgs = z.infer<typeof fileListArgs>
export type FileListResult = z.infer<typeof fileList>
export type FileStat = z.infer<typeof fileStat>
export type FileSource = z.infer<typeof fileSource>
export type FileReadArgs = z.infer<typeof readArgs>
export type ReadTextResult = z.infer<typeof textResult>
export type ReadBytesResult = z.infer<typeof bytesResult>
export type FileCreateArgs = z.infer<typeof createArgs>
export type FileReplaceArgs = z.infer<typeof replaceArgs>
const csvTarget = z.strictObject({path:path.refine(csvPath)})
const csvLinksArgs = z.strictObject({
  source:csvTarget.shape.path.optional(), target:path.refine(csvLinkPath).optional(),
  missing:z.boolean().optional(), ...resultPage
})
const csvLinksResult = z.strictObject({
  items:z.array(z.strictObject({source:path,rev:key,row:size,column:size,target:path,missing:z.boolean()})),
  next:size.optional(),coverage
})
export type CsvLinksArgs = z.infer<typeof csvLinksArgs>
export type CsvLinksResult = z.infer<typeof csvLinksResult>
const csvRecord = z.array(z.string())
const csvEdit = z.discriminatedUnion('kind', [
  z.strictObject({kind:z.literal('set'),row:size,column:size,value:z.string()}),
  z.strictObject({kind:z.literal('updateRow'),row:size,
    changes:z.array(z.strictObject({column:size,value:z.string()})).min(1).max(csvColumnLimit)
      .refine(items => new Set(items.map(item=>item.column)).size === items.length)
      .describe('Use each column only once.')}),
  z.strictObject({kind:z.literal('insertRow'),row:size,values:csvRecord}),
  z.strictObject({kind:z.literal('deleteRow'),row:size})
])
const filePreview = z.discriminatedUnion('kind', [
  z.strictObject({kind:z.literal('text'), size, text:z.string(), truncated:z.boolean()}),
  z.strictObject({kind:z.literal('image'), size, mime:key, base64:z.string()}),
  z.strictObject({kind:z.literal('pdf'), size, base64:z.string()}),
  z.strictObject({kind:z.literal('binary'), size})
])
export type FilePreviewData = z.infer<typeof filePreview>
export const pdfPath = (path:string) => /\.pdf$/i.test(path)
const fileChange = z.object({ path, before: z.string().nullable(), after: z.string().nullable(), restoreUnavailable: z.string().optional() })
export type FileChange = z.infer<typeof fileChange>
const pendingDraft = z.object({ path, rev: key, op: key })
const modelSettings = z.strictObject({
  base:key, chat:modelChoice.optional(), overlay:modelChoice.optional(), error:z.string().optional(),
  invalidScope:z.enum(['chat','overlay']).optional()
})
export type ModelSettings = z.infer<typeof modelSettings>
const row = z.looseObject({
  id: key, op: key, hash: z.string(), time: z.string(), origin: z.string(), action: key,
  paths: z.array(path), commit: key, state: z.enum(['Applied','Undone','Kept'])
})
const reversal = z.strictObject({ id: key })
const group = z.strictObject({ assignment: key })
const pending = z.looseObject({ token: key, targets: z.array(entry), references: z.array(path) })
export const tabs = z.strictObject({ targets: z.array(z.string().min(1).max(4101)), active: z.int().min(-1) })
const moveEvent = z.object({ id: key, moves: z.array(z.object({ from: path, to: path })) })
const changed = z.union([z.looseObject({ change: row }), pending])
export const sessionSchema = z.strictObject({ window: key, session: key, root: key, name: z.string() })
export const envelope = z.strictObject({
  window: key, session: key, action: key, args: z.unknown(), op: key.optional()
})
export const state = z.looseObject({ revision: z.int().nonnegative(), unsaved: z.array(path).optional() })
const revision = z.int().nonnegative()
export const openTarget = target.extend({
  base: key.optional(), selection: z.tuple([revision,revision]).optional()
})
const openArgs = openTarget.extend({
  newTab: z.boolean().optional(), background: z.boolean().optional(),
  page: z.int().positive().optional().describe('PDF only, from 1. Omit #page=, base and selection.')
}).refine(({path,page,base,selection}) => {
  if (/\.pdf#page=\d+$/i.test(path)) return false
  return pdfPath(path) ? base === undefined && selection === undefined : page === undefined
})
const toggle = z.strictObject({ show: z.boolean() })
const command = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('open'), args: openArgs, revision }),
  z.strictObject({ action: z.literal('search'), args: z.strictObject({
    query:z.string(), group:z.enum(['All','Commands','Notes','CSV','Chats','Views']).optional()
  }), revision }),
  z.strictObject({ action: z.literal('view'), args:z.strictObject({
    implementation, settings:settings.optional(), newTab:z.boolean().optional()
  }), revision }),
  z.strictObject({ action: z.literal('viewSettings'), args:z.strictObject({settings}), revision }),
  z.strictObject({ action: z.literal('resetViewSettings'), args:empty, revision }),
  z.strictObject({ action:z.literal('folder'),args:target,revision }),
  z.strictObject({ action:z.literal('setFolders'),args:z.strictObject({expand:z.boolean()}),revision }),
  z.strictObject({ action:z.literal('newTab'),args:empty,revision }),
  z.strictObject({ action:z.literal('conversation'),args:z.strictObject({conversation:key,message:key.optional()}),revision }),
  z.strictObject({ action:z.literal('pin'),args:z.strictObject({path:path.nullable()}),revision }),
  z.strictObject({ action: z.literal('back'), args: empty, revision }),
  z.strictObject({ action: z.literal('forward'), args: empty, revision }),
  z.strictObject({ action: z.literal('edit'), args: empty, revision }),
  z.strictObject({ action: z.literal('read'), args: empty, revision }),
  z.strictObject({ action: z.literal('history'), args: target.partial(), revision }),
  z.strictObject({ action: z.literal('activate'), args: reversal, revision }),
  z.strictObject({ action: z.literal('close'), args: reversal, revision }),
  z.strictObject({ action: z.literal('reorder'), args: reversal.extend({ before: key.optional() }), revision }),
  z.strictObject({ action: z.literal('setWidth'), args: z.strictObject({
    panel: z.enum(['files','chat']), width: z.number().nonnegative()
  }), revision }),
  z.strictObject({ action: z.literal('space'), args: toggle, revision }),
  z.strictObject({ action: z.literal('chat'), args: toggle, revision }),
  z.strictObject({ action: z.literal('files'), args: toggle, revision })
])
export const clientEvent = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('state'), state }),
  z.strictObject({ type: z.literal('ack'), id: key, state, error: z.string().optional() })
])
export type Session = z.infer<typeof sessionSchema>
export type WindowState = z.infer<typeof state>
export type Command = z.infer<typeof command> & { id: string, type: 'command' }
export type Tabs = z.infer<typeof tabs>
export type MoveEvent = { id: string, moves: Move[] }
export type Snapshot = {
  drafts?: z.infer<typeof pendingDraft>[]
  agent?: AgentState
  codex?: ModelSettings
  tree: Entry[], history: Row[], warning: string,
  tabs: Tabs, icons: Record<string,string>, moveEvents: MoveEvent[]
}
export type Result = { change: Row } | { token: string, targets: Entry[], references: string[] }
export type Note = { path: string, rev: string, text: string }
export type DraftWrite = { rev: string, pending?: string, change?: Row }

function action<A extends z.ZodType>(description: string, args: A, result: z.ZodType, mutation = false) {
  return { description, args, result, mutation }
}
const mutation = <A extends z.ZodType>(description: string, args: A) => action(description, args, changed, true)

// Only the requesting browser window can confirm a manual deletion.
export const catalog = {
  actions: action('Discover available actions and schemas', empty, z.array(z.object({ name: key }))),
  snapshot: action('File tree, history and warnings', empty,
    z.object({ tree: z.array(entry), history: z.array(row), drafts:z.array(pendingDraft).optional(), warning: z.string(),
      tabs, icons: z.record(z.string(),z.string()), codex:modelSettings, moveEvents: z.array(moveEvent) })),
  modelSettings: action('Model choices, defaults and revision', empty,
    modelSettings.extend({models:z.array(agentModel)})),
  setModel: mutation('Set default at modelSettings revision. Null follows Codex.',
    z.strictObject({scope:z.enum(['chat','overlay']), base:key, choice:modelChoice.nullable()})),
  search: action('Find notes, messages or CSV data (zero-based rows and columns). Cite Note.md#L7 or space:chat/{conversation}/{message}', searchArgs, searchResult),
  links: action('Note links by exact source or target', linksArgs, linksResult),
  tasks: action('Filter tasks in browser time zone', taskQuery, tasksResult),
  retryIndex: action('Reindex skipped sources', empty, coverage),
  task: mutation('Edit checkbox or date at source position',
    base.extend({ box:revision, edit:taskEdit })),
  csv: action('Read CSV header, rows and revision',
    csvTarget, csvTarget.extend({rev:key,header:csvRecord,rows:z.array(csvRecord)})),
  csvLinks: action('CSV links by exact source or target. Use missing=true for broken links. Zero-based data rows and columns.', csvLinksArgs, csvLinksResult),
  editCsv: mutation('Set cells together, insert or delete one row at CSV revision. Zero-based positions exclude header.',
    csvTarget.extend({base:key,edit:csvEdit})),
  patch: mutation('One targeted Codex patch to Markdown, CSV or shared code. Use base=absent for Add, else current rev.',
    z.strictObject({base:key,patch:z.string().min(1)})),
  saveView: mutation('Save existing view settings as *.view.md. Cite view paths as code.',
    target.extend({implementation,settings})),
  readView: action('Read a saved view variant',target,customView),
  views: action('List view implementations',empty,
    z.array(z.strictObject({implementation,name:customView.shape.name,icon:viewIcon}))),
  resolveView: action('Read view defaults and bundled code',z.strictObject({implementation}),customView),
  example: action('Read a built-in view and code',z.strictObject({implementation}),customView),
  loadSource: action('Read custom code, revision and variants',
    z.strictObject({implementation}),source.extend({rev:key,variants:z.array(path)})),
  saveCustom: mutation('New ID, code and *.view.md. Read /sdk/README.md via run_script. Cite view paths as code.',
    z.strictObject({path,implementation,settings,source,icon:viewIcon.optional()})),
  updateSource: mutation('Edit shared view code at revision',
    z.strictObject({implementation,base:key,source})),
  invokeView: action('Check the bound operation before invoking. Opening or refreshing never authorizes a write.',
    z.strictObject({instance:key,revision,name:key,args:z.record(z.string(),z.unknown())}),z.union([changed,state]),true),
  sources: action('List notes and folders',empty,z.object({notes:z.array(path),folders:z.array(path)})),
  files: action('List files using next as cursor. With inventory, mark reviewed revisions processed.',fileListArgs,fileList),
  stat: action('Get file ref {path,rev}',target,fileStat),
  create: action('New file from ref, text or Base64. No overwrite.',createArgs,z.object({change:row,rev:fileRev}),true),
  replace: action('Replace file in place at inspected rev',replaceArgs,z.object({change:row,rev:fileRev}),true),
  attachment: action('Read local image by path',
    target,z.object({path,base64:z.string(),rev:key,mime:key})),
  saveTabs: action('Remember active position and ordered tab targets in this workspace copy', tabs, tabs),
  references: action('Verified links to file or folder', target,
    z.object({ references: z.array(path) })),
  move: mutation('Move or rename and repair verified links', fileItem.extend({ to: path })),
  icon: mutation('Set folder icon. Empty clears it.',
    target.extend({ icon: z.string().regex(/^[A-Za-z0-9_-]{0,80}$/) })),
  pasteImage: mutation('Paste a local image in the editor', target.extend({
    base64: z.base64(),
    onConflict: z.literal('rename').optional().describe('Append a number if the name is taken. Use the saved path in change.paths[0].')
  })),
  read: action('UTF-8 or as=bytes for Base64 ranges. Continue with offset=next and ref.rev.', readArgs, z.union([textResult,bytesResult])),
  preview: action('Preview a file at its current tree revision in the browser', base, filePreview),
  detail: action('Compare change versions', reversal,
    z.array(fileChange)),
  editText: mutation('Apply an editor change to Markdown or CSV text, synchronizing matching headings', target.extend({base:fileRev, text:z.string()})),
  writeDraft: action('Write an open note or CSV file to disk', base.extend({text:z.string()}),
    z.object({rev:key, pending:key.optional(), change:row.optional()}), true),
  finishDraft: action('Record the last acknowledged edit in history', target.extend({op:key}),
    z.object({ok:z.literal(true), history:z.array(row)})),
  restore: mutation('Restore Markdown. Check detail for source and side, read for path and base.',
    base.extend({id:key, source:path, side:z.enum(['before','after'])})),
  mkdir: mutation('Create folder', target),
  delete: mutation('Delete file or entire folder with Undo', fileItem),
  undo: mutation('Reverse one applied change', reversal),
  redo: mutation('Reapply one undone change', reversal),
  undoGroup: mutation('Reverse remaining changes in an assignment', group),
  redoGroup: mutation('Reapply just the last group undo', group),
  confirm: action('Approve a pending deletion in the requesting window', z.strictObject({ token: key }), changed),
  inspect: action('Inspect the originating window', empty, state),
  command: action('Control window at revision from inspect. Reinspect on lost reply.', command, state)
}
export type Action = keyof typeof catalog
export function describe() {
  return Object.entries(catalog).filter(([name]) => name !== 'confirm').map(([name, item]) => ({
    name, description: item.description, requiresOperationId: item.mutation,
    args: z.toJSONSchema(item.args), result: z.toJSONSchema(item.result)
  }))
}

export type Request = {
  [A in Action]: { action: A, args: z.infer<(typeof catalog)[A]['args']> }
}[Action]

export function validate(action: string, args: unknown): Request {
  if (!Object.hasOwn(catalog, action)) throw Error('Unknown action')
  const item = catalog[action as Action]
  const parsed = item.args.safeParse(args)
  if (!parsed.success) throw Error('Invalid arguments for ' + action)
  return { action, args: parsed.data } as Request
}
