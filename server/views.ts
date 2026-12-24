import { isUtf8 } from 'node:buffer'
import { readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { parseMarkdown } from '../shared/markdown.ts'
import { indexedNote } from '../shared/search.ts'
import { bundledView, type BundledView, implementation as implementationId, parseView, serializeView, serializeCustom, serializeMetadata, viewName, viewPath,
  type CustomView, type Source } from '../shared/views.ts'
import type { Filters } from '../shared/tasks.ts'
import type { MoveEvent } from '../shared/api.ts'
import type { Edit } from '../shared/model.ts'
import { rev, type Store } from './store.ts'
import { allowed, checkName, checkPath, referenceHandlers, viewMetadata, within } from './files.ts'

const ordinary = (path: string) => allowed(path) && !/^\.space(?:\/|$)/i.test(path)

function readText(store: Store, path: string) {
  const data = store.read(path)
  if (!Buffer.isBuffer(data) || !isUtf8(data) || data.includes(0)) throw Error('Missing or invalid file: ' + path)
  return data.toString()
}

export function sources(store:Store) {
  const tree = store.tree()
  return {
    folders:tree.filter(e => e.dir && ordinary(e.path)).map(e => e.path),
    notes:tree.filter(e => !e.dir && indexedNote(e.path)).map(e => e.path)
  }
}

export function attachment(store:Store,path:string,note:string) {
  const images: Record<string,string> = {
    '.png':'image/png','.jpeg':'image/jpeg','.jpg':'image/jpeg','.gif':'image/gif',
    '.avif':'image/avif','.bmp':'image/bmp','.webp':'image/webp'
  }
  const mime = images[extname(path).toLowerCase()]
  if (!ordinary(path) || !mime || !indexedNote(note) ||
      !parseMarkdown(readText(store,note),note).links.some(link => link.path === path && link.kind !== 'wiki'))
    throw Error('Expected an image referenced in an ordinary note')
  const data = store.read(path)
  if (!Buffer.isBuffer(data)) throw Error('Image unavailable')
  return {path,mime,rev:rev(data),base64:data.toString('base64')}
}

function references(settings:CustomView['settings']) {
  const {source,folder,sources = []} = settings
  if (!Array.isArray(sources)) throw Error('Expected a list of source paths')
  const paths = [source,folder,...sources].filter(p => p !== undefined && p !== '')
  for (const path of paths) {
    if (typeof path !== 'string') throw Error('Expected source paths')
    checkPath(path)
  }
  return paths as string[]
}

export function readView(store: Store, path: string) {
  if (!viewPath(path)) throw Error('Saved view unavailable')
  const view = parseView(readText(store,path))
  if ('settings' in view) references(view.settings)
  else if (view.filters.folder) checkPath(view.filters.folder)
  return view
}

function newView(store:Store,path:string) {
  const name = viewName(path)
  if (!viewPath(path) || !name.trim() || name.trim() !== name || !ordinary(path))
    throw Error('Choose a view name and an ordinary folder')
  checkName(store.tree(),path)
  return name
}

export function saveView(store: Store, path: string, filters: Filters) {
  const name = newView(store,path)
  if (filters.folder) {
    checkPath(filters.folder)
    if (within(filters.folder,'.space') || store.revision(filters.folder) !== 'dir')
      throw Error('Choose an ordinary source folder')
  }
  const data = Buffer.from(serializeView({name,implementation:'tasks',filters}))
  return { edits:[{path,base:'absent',data}] }
}

const bundled = (id:string): id is BundledView => bundledView.safeParse(id).success

function defaults(implementation:BundledView): CustomView {
  if (implementation === 'graph') return {name:'Knowledge Graph',implementation,settings:{}}
  if (implementation === 'bookshelf') return {
    name:'Bookshelf',implementation,settings:{source:'Books/Reading List.md',filter:'All',sort:'Title'}
  }
  return {name:'Task overview',implementation,settings:{folder:'Projects'}}
}

export function example(implementation:BundledView): CustomView {
  const read = (file:string) => readFileSync(join(import.meta.dirname,'../sdk/examples',implementation,file),'utf8')
  const source = {api:1,html:read('index.html'),css:read('styles.css'),js:read('view.js')}
  return {...defaults(implementation),source}
}

export const codeRoot = (id:string) => '.space/views/' + id
const resources = {html:'index.html',css:'styles.css',js:'view.js',api:'api.md'}
type Files = Record<keyof typeof resources,string>
const keys = Object.keys(resources) as (keyof Files)[]
const revision = (files:Files) => rev(Buffer.from(JSON.stringify(keys.map(key => files[key]))))

function metadata(id:string,text:string) {
  const path = codeRoot(id) + '/api.md'
  const api = Number(/^- API: (\d+)\r?$/m.exec(text)?.[1])
  if (api !== 1) throw Error('Unsupported Space API version in ' + path + '. Expected 1.')
  try {
    const view = parseView(text)
    if ('settings' in view && view.implementation === id) {
      references(view.settings)
      return {view,api}
    }
  } catch { /* Report the file that must be repaired. */ }
  throw Error('Invalid view definition in ' + path)
}

// Until the first save there is no workspace api.md for a move to repair.
// Follow the shipped source through the recorded moves, independently of
// the source or filters the user chose in a particular tab.
function workspaceExample(id:BundledView,events:MoveEvent[]) {
  const view = example(id)
  if (id === 'graph') return view
  const key = id === 'bookshelf' ? 'source' : 'folder'
  let path = view.settings[key]
  for (const {moves} of events) path = moves.find(m => m.from === path)?.to ?? path
  view.settings[key] = path
  return view
}

export function resolveView(store:Store,id:string,events:MoveEvent[]): CustomView {
  if (bundled(id) && store.revision(codeRoot(id)) === 'absent') return workspaceExample(id,events)
  return metadata(id,readText(store,codeRoot(id) + '/api.md')).view
}

export function views(store:Store) {
  const names = new Map([['tasks','Tasks']])
  for (const id of bundledView.options) names.set(id,defaults(id).name)
  for (const {path,dir} of store.tree()) {
    if (!dir || !path.startsWith('.space/views/')) continue
    const id = path.slice('.space/views/'.length)
    if (!implementationId.safeParse(id).success) continue
    // Keep an invalid installation discoverable without blocking healthy views.
    try { names.set(id,metadata(id,readText(store,path + '/api.md')).view.name) }
    catch { if (!names.has(id)) names.set(id,id) }
  }
  return Array.from(names,([implementation,name]) => ({implementation,name}))
}

function checkSource(source:Source,path:string) {
  if (source.api !== 1) throw Error('Unsupported Space API version in ' + path + '/api.md. Expected 1.')
  if (!source.html.trim() && !source.js.trim()) throw Error('Empty implementation at ' + path)
  for (const value of [source.html,source.css,source.js])
    if (value.includes('\0') || !value.isWellFormed()) throw Error('Invalid source text at ' + path)
}

function readFiles(store:Store, id:string) {
  const files = {} as Files
  for (const key of keys) files[key] = readText(store,codeRoot(id) + '/' + resources[key])
  return files
}

function sourceEdits(id:string,source:Source,api:string,old?:Files) {
  const path = codeRoot(id)
  checkSource(source,path)
  const data = {...source,api}
  return keys.filter(key => data[key] !== old?.[key]).map(key => ({
    path:path + '/' + resources[key],data:Buffer.from(data[key]),
    base:old ? rev(Buffer.from(old[key])) : 'absent'
  }))
}

// A broken settings file can still depend on its implementation. Check the
// identifier directly before removing any shared files during a reversal.
export function variants(store:Store,id:string) {
  const paths: string[] = []
  for (const {path,dir} of store.tree()) {
    if (dir || !viewPath(path) || !allowed(path)) continue
    const bytes = store.read(path)
    if (!Buffer.isBuffer(bytes)) continue
    // An invalid variant must not block other views, but a readable ID
    // still keeps its implementation alive on first-save undo.
    const text = bytes.toString()
    if (text.split(/\r?\n/).includes('- View: ' + id)) paths.push(path)
  }
  return paths
}

export function loadSource(store:Store,id:string) {
  const files = readFiles(store,id)
  const {api} = metadata(id,files.api)
  const source = {...files,api}
  checkSource(source,codeRoot(id))
  return {...source,rev:revision(files),variants:variants(store,id)}
}

export function saveCustom(store:Store, args:{path:string,implementation:string,
  settings:CustomView['settings'],source?:Source},events:MoveEvent[]) {
  const {path,implementation,settings,source} = args
  const name = newView(store,path)
  references(settings)
  const edits: Edit[] = []
  const dir = codeRoot(implementation)
  if (store.revision(dir) === 'absent') {
    if (!bundled(implementation) && bundled(implementation.toLowerCase()))
      throw Error('Use the exact bundled ID or choose another implementation ID.')
    const installed = bundled(implementation) ? workspaceExample(implementation,events) : undefined
    const initial = installed?.source ?? source
    if (!initial) throw Error('Missing implementation: ' + dir)
    if (source && keys.some(key => source[key] !== initial[key]))
      throw Error('Use a new implementation ID for custom code or omit source for the bundled view.')
    checkName(store.tree(),dir)
    const view = installed ?? {name,implementation,settings}
    const api = serializeMetadata(view,initial.api)
    edits.push(...sourceEdits(implementation,initial,api))
  } else {
    const current = loadSource(store,implementation)
    if (source && keys.some(key => source[key] !== current[key]))
      throw Error('Implementation already exists. Update the shared code explicitly or choose another ID.')
  }
  const data = Buffer.from(serializeCustom({name,implementation,settings}))
  edits.push({path,base:'absent',data})
  return {edits,implementation}
}

export function updateSource(store:Store,id:string,base:string,source:Source) {
  const old = readFiles(store,id)
  if (revision(old) !== base) throw Error('Shared code has changed. Check the latest version.')
  const edits = sourceEdits(id,source,old.api,old)
  if (!edits.length) throw Error('Shared code is unchanged')
  return {edits,implementation:id,variants:variants(store,id)}
}

// Rewrite only structured fields. Preserve comments, extra settings and line endings.
referenceHandlers.push({
  accepts:path => viewMetadata(path) || allowed(path) && viewPath(path),
  repair(path,text,targets) {
    let view
    let refs:string[] = []
    try {
      view = viewMetadata(path) ? metadata(path.split('/')[2],text).view : parseView(text)
      if ('settings' in view) refs = references(view.settings)
    } catch { return {text,references:[]} }
    const to = targets.get(path)
    if (to && viewName(to) !== viewName(path))
      text = text.replace(/^# [^\r\n]*/, () => '# ' + viewName(to))
    if ('settings' in view) {
      if (refs.some(p => targets.has(p))) {
        const moved = (p:string) => targets.get(p) ?? p
        text = text.replace(/^- (Source|Folder): ([^\r\n]*)/gm,
          (_,label,p) => '- ' + label + ': ' + moved(p))
        text = text.replace(/^- Settings: ([^\r\n]*)/m, (_,json) => {
          const value = JSON.parse(json)
          for (const key of ['source','folder']) if (value[key]) value[key] = moved(value[key])
          if (value.sources) value.sources = value.sources.map(moved)
          return '- Settings: ' + JSON.stringify(value)
        })
      }
      return {text,references:refs}
    }
    const folder = view.filters.folder
    const source = targets.get(folder)
    if (source) text = text.replace(/^- Source: [^\r\n]*/m, () => '- Source: ' + source + '/')
    return {text,references:folder ? [folder] : []}
  }
})
