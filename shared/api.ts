import { z } from 'zod'
import type { Entry, Row } from './model.ts'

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
const pending = z.looseObject({ token: key, targets: z.array(entry) })
const changed = z.union([z.looseObject({ change: row }), pending])
export const sessionSchema = z.strictObject({ window: key, session: key, root: key, name: z.string() })
export const envelope = z.strictObject({
  window: key, session: key, action: key, args: z.unknown(), op: key.optional()
})
export const state = z.looseObject({ revision: z.int().nonnegative() })
const revision = z.int().nonnegative()
const toggle = z.strictObject({ show: z.boolean() })
const command = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('open'), args: target, revision }),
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
export type Snapshot = { tree: Entry[], history: Row[], warning: string }
export type Result = { change: Row } | { token: string, targets: Entry[] }
export type Note = { path: string, rev: string, text: string }

function action<A extends z.ZodType>(description: string, args: A, result: z.ZodType, mutation = false) {
  return { description, args, result, mutation }
}
const mutation = <A extends z.ZodType>(description: string, args: A) => action(description, args, changed, true)

// Only the connected browser has confirmation authority.
export const catalog = {
  actions: action('Discover available actions and schemas', empty, z.array(z.object({ name: key }))),
  snapshot: action('Read files, change history and recovery warnings', empty,
    z.object({ tree: z.array(entry), history: z.array(row), warning: z.string() })),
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
