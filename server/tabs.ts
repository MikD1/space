import { z } from 'zod'
import { tabs, type MoveEvent, type Tabs } from '../shared/api.ts'
import { implementation } from '../shared/views.ts'
import { tabFilePath, tabFileTarget } from '../shared/tabs.ts'
import type { Entry } from '../shared/model.ts'
import type { Store } from './store.ts'
import { allowed } from './files.ts'

const saved = tabs.extend({ lastMove: z.string().nullable() })
function valid(target: string) {
  const path = tabFilePath(target)
  if (path !== undefined) return path.length <= 4096 && allowed(path)
  return target === 'blank' || target === 'history' ||
    target.startsWith('view:') && implementation.safeParse(target.slice(5)).success
}

// Persist the move cursor alongside the paths. If the process stops between
// publishing a Git move and updating local tabs, the next read closes the gap.
export function readTabs(store: Store, tree: Entry[], moves: MoveEvent[], reconcile = false): Tabs {
  const snapshot = store.localTabs()
  if (!snapshot) return { targets:[], active:-1 }
  const { targets, active, lastMove } = saved.parse(JSON.parse(snapshot.toString()))
  const index = lastMove ? moves.findIndex(move => move.id === lastMove) : -1
  const pending = lastMove && index === -1 ? [] : moves.slice(index + 1)
  const existing = new Set(tree.filter(e => !e.dir).map(e => e.path))
  const result: Tabs = {targets:[],active:-1}
  for (const [i, savedTarget] of targets.entries()) {
    let target = savedTarget
    let path = tabFilePath(target)
    if (path !== undefined) {
      for (const {moves} of pending) path = moves.find(m => m.from === path)?.to ?? path
      if (!existing.has(path)) continue
      target = tabFileTarget(path)
    }
    if (!valid(target)) continue
    if (i >= active && result.active < 0) result.active = result.targets.length
    result.targets.push(target)
  }
  if (result.active < 0) result.active = result.targets.length - 1
  if (reconcile && pending.length) writeTabs(store,result,moves)
  return result
}

export function writeTabs(store: Store, args: Tabs, moves: MoveEvent[]) {
  const { targets, active } = args
  if (!targets.every(valid) || (targets.length ? active < 0 || active >= targets.length : active !== -1))
    throw Error('Invalid tab targets or active position')
  const record = { targets, active, lastMove: moves.at(-1)?.id ?? null }
  store.localTabs(Buffer.from(JSON.stringify(record,null,2) + '\n'))
  return args
}
