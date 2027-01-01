import { csvLinkPath } from '../shared/csv-links.ts'
import { incoming } from '../shared/incoming.ts'
import { indexedNote } from '../shared/search.ts'
import { ordinaryViewFile, validFileFolder } from '../shared/view-files.ts'
import type { Entry } from '../shared/model.ts'
import type { Refresh } from '../sdk/watch.ts'

type Snapshot = {tree:Entry[], index:number, connected:boolean}

// Invalidate folder queries by scope. Only individually requested files
// and ordinary note and folder membership changes need paths in the frame.
export function viewUpdates(initial:Snapshot) {
  let previous = initial
  const files = new Set<string>()
  const stats = new Set<string>()
  const direct = new Set<string>(), recursive = new Set<string>()
  let listing = false

  // Called after the bridge has validated the query, before awaiting the result.
  // Track missing files too so a failed read can recover when a file appears.
  function observe(action:string, args:object) {
    if (action === 'sources') listing = true
    if (action === 'files') {
      const folder = 'folder' in args ? args.folder : ''
      if (typeof folder === 'string' && validFileFolder(folder)) {
        const scopes = 'recursive' in args && args.recursive === false ? direct : recursive
        scopes.add(folder)
      }
      return
    }
    if (!('path' in args) || typeof args.path !== 'string') return
    const {path} = args
    if (action === 'stat' || action === 'read' || action === 'csv') {
      if (!ordinaryViewFile(path)) return
      files.add(path)
      if (action === 'stat') stats.add(path)
    }
    if (action === 'attachment' && csvLinkPath(path) && /\.(png|jpe?g|gif|webp|avif|bmp)$/i.test(path)) files.add(path)
  }

  const visible = (entry:Entry) => entry.dir
    ? !incoming(entry.path) && !/^\.space(?:\/|$)/i.test(entry.path) : indexedNote(entry.path)
  function changes(next:Snapshot):Refresh {
    const before = previous
    previous = next
    const index = before.index !== next.index
    const reset = next.connected && !before.connected
    const paths:string[] = [], notes:string[] = [], metadata:string[] = []
    const folders = {direct:new Set<string>(),recursive:new Set<string>()}
    const watching = direct.size || recursive.size

    // An empty folder matters to a query for that exact source. Its parents
    // list only files, but recursive parents also report inaccessible folders.
    function invalidate({path,dir,unavailable}:Entry) {
      if (dir) {
        if (!validFileFolder(path)) return
        if (direct.has(path)) folders.direct.add(path)
        if (recursive.has(path)) folders.recursive.add(path)
        if (!unavailable) return
      } else if (!ordinaryViewFile(path)) return
      let parent = path.substring(0,path.lastIndexOf('/'))
      if (!dir && direct.has(parent)) folders.direct.add(parent)
      while (true) {
        if (recursive.has(parent)) folders.recursive.add(parent)
        if (!parent) break
        parent = parent.substring(0,parent.lastIndexOf('/'))
      }
    }

    if (before.tree !== next.tree && !reset && (listing || files.size || watching)) {
      const old = new Map(before.tree.map(entry => [entry.path,entry]))
      for (const entry of next.tree) {
        const {path,dir,rev} = entry
        const prior = old.get(path)
        old.delete(path)
        if (files.has(path)) {
          if (prior?.rev !== rev || prior.dir !== dir || prior.unavailable !== entry.unavailable) paths.push(path)
          else if (stats.has(path) && (prior.size !== entry.size || prior.mtimeMs !== entry.mtimeMs)) metadata.push(path)
        }
        if (listing && prior?.dir !== dir && (visible(entry) || (prior && visible(prior)))) notes.push(path)
        if (watching) {
          if (!prior || prior.dir !== dir || prior.unavailable !== entry.unavailable) {
            invalidate(entry)
            if (prior) invalidate(prior)
          } else if (!dir && (prior.rev !== rev || prior.size !== entry.size || prior.mtimeMs !== entry.mtimeMs))
            invalidate(entry)
        }
      }
      for (const [path,entry] of old) {
        if (files.has(path)) paths.push(path)
        if (listing && visible(entry)) notes.push(path)
        if (watching) invalidate(entry)
      }
    }
    const changes:Refresh = {paths,notes,index,reset}
    if (metadata.length) changes.metadata = metadata
    if (folders.direct.size || folders.recursive.size) changes.folders = folders
    return changes
  }
  return {observe,changes}
}
