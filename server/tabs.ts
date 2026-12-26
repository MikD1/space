import { z } from 'zod'
import { tabs, type MoveEvent, type Panels, type Tabs } from '../shared/api.ts'
import { implementation } from '../shared/views.ts'
import type { Entry } from '../shared/model.ts'
import type { Store } from './store.ts'
import { allowed } from './files.ts'

const saved = tabs.extend({
  lastMove: z.string().nullable(),
  panels: tabs.shape.panels.catch(undefined)
})
const valid = (target: string) => target.startsWith('view:')
  ? implementation.safeParse(target.slice(5)).success
  : target === 'blank' || target === 'history' || allowed(target) && /\.md$/i.test(target)

function load(store: Store, replacingTabs = false) {
  const snapshot = store.localTabs()
  if (!snapshot) return
  // Only an explicit tab save can replace an unreadable tab list.
  try { return saved.parse(JSON.parse(snapshot.toString())) }
  catch (error) { if (!replacingTabs) throw error }
}

function save(store: Store, record: z.infer<typeof saved>) {
  store.localTabs(Buffer.from(JSON.stringify(record,null,2) + '\n'))
}

// Keep the last move cursor paired with its paths, even when another window
// changes a divider before a pending rename has been reconciled.
export function writePanels(store: Store, panels: Panels) {
  const record = load(store) ?? {targets:[], active:-1, lastMove:null}
  save(store, {...record, panels:{...record.panels,...panels}})
  return {panels}
}

// Persist the move cursor alongside the paths. If the process stops between
// publishing a Git move and updating local tabs, the next read closes the gap.
export function readTabs(store: Store, tree: Entry[], moves: MoveEvent[], reconcile = false): Tabs {
  const record = load(store)
  if (!record) return { targets:[], active:-1 }
  const { targets, active, lastMove, panels } = record
  const index = lastMove ? moves.findIndex(move => move.id === lastMove) : -1
  const pending = lastMove && index === -1 ? [] : moves.slice(index + 1)
  const existing = new Set(tree.filter(e => !e.dir).map(e => e.path))
  const result: Tabs = {targets:[],active:-1}
  if (panels) result.panels = panels
  for (const [i, path] of targets.entries()) {
    let target = path
    if (/\.md$/i.test(path)) {
      for (const {moves} of pending) target = moves.find(m => m.from === target)?.to ?? target
    }
    if (!valid(target) || /\.md$/i.test(target) && !existing.has(target)) continue
    if (i >= active && result.active < 0) result.active = result.targets.length
    result.targets.push(target)
  }
  if (result.active < 0) result.active = result.targets.length - 1
  if (reconcile && pending.length) save(store, {...result, lastMove:pending.at(-1)!.id})
  return result
}

export function writeTabs(store: Store, args: Tabs, moves: MoveEvent[]) {
  const { targets, active } = args
  if (!targets.every(valid) || (targets.length ? active < 0 || active >= targets.length : active !== -1))
    throw Error('Invalid tab targets or active position')
  const panels = load(store,true)?.panels
  save(store, {targets, active, panels, lastMove:moves.at(-1)?.id ?? null})
  return args
}
