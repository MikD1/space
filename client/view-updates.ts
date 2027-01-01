import { csvLinkPath } from '../shared/csv-links.ts'
import { incoming } from '../shared/incoming.ts'
import { indexedNote } from '../shared/search.ts'
import type { Entry } from '../shared/model.ts'
import type { Refresh } from '../sdk/watch.ts'

type Snapshot = {tree:Entry[], index:number, connected:boolean}

// Keep the full workspace inventory in the host. A frame only needs invalidations
// for paths it has queried and membership changes visible through sources.
export function viewUpdates(initial:Snapshot) {
  let previous = initial
  const files = new Set<string>()
  let listing = false

  // Called after the bridge has validated the query, before awaiting the result.
  // Track missing files too so a failed read can recover when a file appears.
  function observe(action:string, args:object) {
    if (action === 'sources') listing = true
    if (!('path' in args) || typeof args.path !== 'string') return
    const {path} = args
    if (action === 'read' || action === 'csv' ||
        (action === 'attachment' && csvLinkPath(path) && /\.(png|jpe?g|gif|webp|avif|bmp)$/i.test(path)))
      files.add(path)
  }

  const visible = (entry:Entry) => entry.dir
    ? !incoming(entry.path) && !/^\.space(?:\/|$)/i.test(entry.path) : indexedNote(entry.path)
  function changes(next:Snapshot):Refresh {
    const before = previous
    previous = next
    const index = before.index !== next.index
    const reset = next.connected && !before.connected
    const paths:string[] = [], notes:string[] = []
    if (before.tree !== next.tree && !reset && (listing || files.size)) {
      const old = new Map(before.tree.map(entry => [entry.path,entry]))
      for (const entry of next.tree) {
        const {path,dir,rev} = entry
        const prior = old.get(path)
        old.delete(path)
        if (files.has(path) && prior?.rev !== rev) paths.push(path)
        if (listing && prior?.dir !== dir && (visible(entry) || (prior && visible(prior)))) notes.push(path)
      }
      for (const [path,entry] of old) {
        if (files.has(path)) paths.push(path)
        if (listing && visible(entry)) notes.push(path)
      }
    }
    return {paths,notes,index,reset}
  }
  return {observe,changes}
}
