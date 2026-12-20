import { isUtf8 } from 'node:buffer'
import { parseView, serializeView, viewName, viewPath } from '../shared/views.ts'
import type { Filters } from '../shared/tasks.ts'
import type { Store } from './store.ts'
import { allowed, checkName, checkPath, referenceHandlers, within } from './files.ts'

export function readView(store: Store, path: string) {
  const data = store.read(path)
  if (!viewPath(path) || !Buffer.isBuffer(data) || !isUtf8(data)) throw Error('Saved view unavailable')
  const view = parseView(data.toString())
  if (view.filters.folder) checkPath(view.filters.folder)
  return view
}

export function saveView(store: Store, path: string, filters: Filters) {
  const name = viewName(path)
  if (!viewPath(path) || !name.trim() || name.trim() !== name || within(path,'.space'))
    throw Error('Choose a view name and an ordinary folder')
  checkName(store.tree(),path)
  if (filters.folder) {
    checkPath(filters.folder)
    if (within(filters.folder,'.space') || store.revision(filters.folder) !== 'dir')
      throw Error('Choose an ordinary source folder')
  }
  const data = Buffer.from(serializeView({name,implementation:'tasks',filters}))
  return { edits:[{path,base:'absent',data}] }
}

// Rewrite only the structured fields. Preserve comments, extra settings and line endings.
referenceHandlers.push({
  accepts:path => allowed(path) && viewPath(path),
  repair(path,text,targets) {
    let view
    try { view = parseView(text) } catch { return {text,references:[]} }
    const folder = view.filters.folder
    const to = targets.get(path)
    if (to && viewName(to) !== viewName(path))
      text = text.replace(/^# [^\r\n]*/, () => '# ' + viewName(to))
    const source = targets.get(folder)
    if (source) text = text.replace(/^- Source: [^\r\n]*/m, () => '- Source: ' + source + '/')
    return {text,references:folder ? [folder] : []}
  }
})
