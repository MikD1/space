import { z } from 'zod'
import type { Change } from '../shared/model.ts'
import { ordinaryViewFile } from '../shared/view-files.ts'
import { implementation } from '../shared/views.ts'
import { completedAssignment, type CompletedAssignment } from './completion.ts'

const actions = {
  create: 'Create file', replace: 'Replace file', editText: 'Save note',
  restore: 'Restore note version', task: 'Update task', icon: 'Set folder icon',
  setModel: 'Set Codex default',
  mkdir: 'Create folder', move: 'Move item', delete: 'Delete item', pasteImage: 'Add image',
  downloadAttachment: 'Download attachment',
  saveView: 'Save view', saveCustom: 'Save custom view', updateSource: 'Update view code',
  patch: 'Apply patch', editCsv: 'Edit CSV row',
  undo: 'Undo change', redo: 'Redo change', conversation: 'Save conversation state'
}
const key = z.string().min(1).max(160)
const path = z.string().min(1).max(4096)
const paths = z.array(path)
const changeRecord = z.strictObject({
  version: z.literal(1),
  change: z.strictObject({
    id: key.regex(/^[\w-]+$/), op: key, hash: z.string(), time: z.string(), origin: z.enum(['You','Codex','Space']),
    action: z.enum(Object.keys(actions) as (keyof typeof actions)[]), paths,
    assignment: key.optional(), attempt: key.optional(), effect: z.string().optional(),
    savedRev: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    incoming: z.literal(true).optional(),
    implementation: implementation.optional(), variants: paths.optional(),
    moves: z.array(z.strictObject({from:path, to:path})).optional(),
    dirsBefore: paths.optional(), dirsAfter: paths.optional(), inverse: key.optional(),
    group: key.optional(), members: z.array(key).optional(), kept: z.boolean().optional(), hidden: z.boolean().optional()
  }),
  completion: completedAssignment.optional()
})
type Record = z.infer<typeof changeRecord>

function subject({change, completion}: Record) {
  if (change.action === 'editText' && /\.csv$/i.test(change.paths[0])) return 'Space: Save CSV'
  return 'Space: ' + (completion ? 'Complete assignment' : actions[change.action])
}

// A completion travels only with the publication that retired its working file.
function matches({change, completion}: Record, removed: string[]) {
  const saving = change.action === 'create' || change.action === 'replace'
  if (change.incoming && (!saving || !change.assignment || !change.effect)) return false
  if (saving && (!change.savedRev || change.paths.length !== 1 || !ordinaryViewFile(change.paths[0]) ||
      change.moves || change.inverse || removed.length)) return false
  if (change.action !== 'conversation') return !completion && !change.hidden
  if (!change.hidden || change.origin !== 'Space' ||
      !change.paths.every(p => /^\.space\/(?:chats\/[\w-]+\.md|assignments\/[\w-]+\.json)$/.test(p))) return false
  if (!completion) return !removed.length
  const path = '.space/assignments/' + completion.id + '.json'
  return removed.length === 1 && removed[0] === path && change.paths.includes(path)
}

export function changeMessage(change: Change, completion: CompletedAssignment | undefined, removed: string[]) {
  const record = changeRecord.parse({version:1, change, completion})
  if (!matches(record, removed)) throw Error('Invalid assignment publication')
  return subject(record) + '\n\nSpace-Change: ' + JSON.stringify(record)
}

export function readRecord(message: string, files: string[], removed: string[]) {
  const match = /^(Space: [^\n]+)\n\nSpace-Change: ([^\n]+)\n?$/.exec(message)
  if (!match) return
  try {
    const record = changeRecord.parse(JSON.parse(match[2]))
    if (subject(record) !== match[1] || !matches(record, removed)) return
    const paths = new Set(record.change.paths)
    // Linked moves can also update citations in private transcripts.
    if (files.every(p => paths.has(p) || (record.change.moves && /^\.space\/chats\/[\w-]+\.md$/.test(p))))
      return record
  } catch { /* An unrelated commit can contain arbitrary or malformed trailers. */ }
}
