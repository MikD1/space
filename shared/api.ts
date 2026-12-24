import type { AgentState } from './agent.ts'
import { z } from 'zod'
import { linksArgs, linksResult, searchArgs, searchResult, tasksResult, coverage } from './search.ts'
import { taskQuery, taskEdit, filters } from './tasks.ts'
import { bundledView, savedView, customView, implementation, source, settings } from './views.ts'
import type { Entry, Move, Row } from './model.ts'

const key = z.string().min(1).max(160)
const path = z.string().min(1).max(4096)
const empty = z.strictObject({})
const target = z.strictObject({ path })
const base = z.strictObject({ path, base: key })
const entry = z.object({ path, dir: z.boolean(), rev: key })
const row = z.looseObject({
  id: key, op: key, hash: z.string(), time: z.string(), origin: z.string(), action: key,
  paths: z.array(path), commit: key, state: z.enum(['Applied','Undone','Kept'])
})
const reversal = z.strictObject({ id: key })
const group = z.strictObject({ assignment: key })
const pending = z.looseObject({ token: key, targets: z.array(entry), references: z.array(path) })
export const tabs = z.strictObject({ targets: z.array(path), active: z.int().min(-1) })
const moveEvent = z.object({ id: key, moves: z.array(z.object({ from: path, to: path })) })
const changed = z.union([z.looseObject({ change: row }), pending])
export const sessionSchema = z.strictObject({ window: key, session: key, root: key, name: z.string() })
export const envelope = z.strictObject({
  window: key, session: key, action: key, args: z.unknown(), op: key.optional()
})
export const state = z.looseObject({ revision: z.int().nonnegative() })
const revision = z.int().nonnegative()
export const openTarget = target.extend({
  base: key.optional(), selection: z.tuple([revision,revision]).optional()
})
const toggle = z.strictObject({ show: z.boolean() })
const example = z.strictObject({implementation:bundledView})
const command = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('open'), args: openTarget.extend({
    newTab: z.boolean().optional(), background: z.boolean().optional()
  }), revision }),
  z.strictObject({ action: z.literal('search'), args: z.strictObject({
    query:z.string(), group:z.enum(['All','Commands','Notes','Chats','Views']).optional()
  }), revision }),
  z.strictObject({ action: z.literal('tasks'), args: z.strictObject({
    filters:filters.optional(), newTab:z.boolean().optional()
  }), revision }),
  z.strictObject({ action: z.literal('filters'), args:z.strictObject({filters}), revision }),
  z.strictObject({ action: z.literal('resetFilters'), args:empty, revision }),
  z.strictObject({ action: z.literal('builtInTasks'), args:empty, revision }),
  z.strictObject({ action: z.literal('view'), args:z.strictObject({
    implementation, newTab:z.boolean().optional()
  }), revision }),
  z.strictObject({ action:z.literal('folder'),args:target,revision }),
  z.strictObject({ action:z.literal('conversation'),args:z.strictObject({conversation:key,message:key.optional()}),revision }),
  z.strictObject({ action:z.literal('pin'),args:z.strictObject({path:path.nullable()}),revision }),
  z.strictObject({ action: z.literal('back'), args: empty, revision }),
  z.strictObject({ action: z.literal('forward'), args: empty, revision }),
  z.strictObject({ action: z.literal('edit'), args: empty, revision }),
  z.strictObject({ action: z.literal('read'), args: empty, revision }),
  z.strictObject({ action: z.literal('history'), args: empty, revision }),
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
  agent?: AgentState
  tree: Entry[], history: Row[], warning: string,
  tabs: Tabs, icons: Record<string,string>, moveEvents: MoveEvent[]
}
export type Result = { change: Row } | { token: string, targets: Entry[], references: string[] }
export type Note = { path: string, rev: string, text: string }

function action<A extends z.ZodType>(description: string, args: A, result: z.ZodType, mutation = false) {
  return { description, args, result, mutation }
}
const mutation = <A extends z.ZodType>(description: string, args: A) => action(description, args, changed, true)

// Only the connected browser has confirmation authority.
export const catalog = {
  actions: action('Discover available actions and schemas', empty, z.array(z.object({ name: key }))),
  snapshot: action('Read files, change history and recovery warnings', empty,
    z.object({ tree: z.array(entry), history: z.array(row), warning: z.string(),
      tabs, icons: z.record(z.string(),z.string()), moveEvents: z.array(moveEvent) })),
  search: action('Find note and message passages. Check coverage and follow page cursors.', searchArgs, searchResult),
  links: action('List note link occurrences by exact source or target. Check coverage and compare targets with sources for missing notes.', linksArgs, linksResult),
  tasks: action('Find tasks by folder, note, heading, relative date or status, using the browser time zone', taskQuery, tasksResult),
  retryIndex: action('Retry indexing skipped sources', empty, coverage),
  task: mutation('Edit the checkbox or final date at the exact source position',
    base.extend({ box:revision, edit:taskEdit })),
  installInstructions: mutation('Copy missing instructions and skills to this workspace',empty),
  patch: mutation('Apply one Codex-format Markdown or shared source patch at an exact revision',
    z.strictObject({base:key,patch:z.string().min(1)})),
  saveView: mutation('Save a named task variant as a new *.view.md file', target.extend({ filters })),
  readView: action('Read a saved view and its default filters',target,z.union([savedView,customView])),
  views: action('List the Views tab entries, one per implementation',empty,
    z.array(z.strictObject({implementation:z.union([z.literal('tasks'),implementation]),name:customView.shape.name}))),
  resolveView: action('Read the original settings of a view other than Tasks and any bundled source',
    z.strictObject({implementation}),customView),
  example: action('Load an installed example without saving it',example,customView),
  loadSource: action('Read versioned custom view code and the saved variants that share it',
    z.strictObject({implementation}),source.extend({rev:key,variants:z.array(path)})),
  saveCustom: mutation('Create a view and its first file with a new ID and source. Omit source for existing views, including bookshelf, overview and graph.',
    z.strictObject({path,implementation,settings,source:source.optional()})),
  updateSource: mutation('Change shared view code at its current revision',
    z.strictObject({implementation,base:key,source})),
  invokeView: action('Invoke one named action published by the current view during an active assignment',
    z.strictObject({instance:key,revision,name:key,args:z.record(z.string(),z.unknown())}),z.union([changed,state]),true),
  sources: action('List ordinary notes and folders',empty,z.object({notes:z.array(path),folders:z.array(path)})),
  attachment: action('Read an embedded local image by its referring note and exact image path',
    target.extend({note:path}),z.object({path,base64:z.string(),rev:key,mime:key})),
  saveTabs: action('Remember active position and ordered tab targets in this workspace copy', tabs, tabs),
  references: action('Find verified incoming references for a file or folder', target,
    z.object({ references: z.array(path) })),
  move: mutation('Move or rename an item and repair verified references', base.extend({ to: path })),
  icon: mutation('Set a folder icon or clear it with an empty value',
    target.extend({ icon: z.string().regex(/^[A-Za-z0-9_-]{0,80}$/) })),
  upload: mutation('Save a new image from base64 encoded bytes', target.extend({ base64: z.base64() })),
  read: action('Read current UTF-8 text with its revision', target, z.object({ path, rev: key, text: z.string() })),
  resource: action('Load a file by path and expected revision', base, z.object({ path, rev: key, base64: z.string() })),
  detail: action('Compare versions for a visible change', reversal,
    z.array(z.object({ path, before: z.string().nullable(), after: z.string().nullable() }))),
  save: mutation('Save Markdown using the current revision, or absent to create', base.extend({ text: z.string() })),
  mkdir: mutation('Create an empty folder', target),
  delete: mutation('Request deletion of a file or folder and its contents', base),
  undo: mutation('Reverse one applied change', reversal),
  redo: mutation('Reapply one undone change', reversal),
  undoGroup: mutation('Reverse remaining changes in an assignment', group),
  redoGroup: mutation('Reapply just the last group undo', group),
  confirm: action('Approve a pending deletion in the requesting window', z.strictObject({ token: key }), changed),
  inspect: action('Inspect the originating window', empty, state),
  command: action('Request an acknowledged command against current window state', command, state)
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
