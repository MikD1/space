import { isUtf8 } from 'node:buffer'
import { readFileSync, readdirSync } from 'node:fs'
import { extname, join } from 'node:path'
import { parseMarkdown } from '../shared/markdown.ts'
import { indexedNote } from '../shared/search.ts'
import { defaultIcon, implementation, parseMetadata, parseView, serializeCustom, serializeMetadata,
  viewName, viewPath, type CustomView, type Source } from '../shared/views.ts'
import type { MoveEvent } from '../shared/api.ts'
import { rev, type Store } from './store.ts'
import { allowed, checkName, checkPath, referenceHandlers, viewMetadata } from './files.ts'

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
  const readable = path.startsWith('.space/attachments/') ? allowed(path) : ordinary(path)
  if (!readable || !mime || !indexedNote(note) ||
      !parseMarkdown(readText(store,note),note).links.some(link => link.path === path && link.kind !== 'wiki'))
    throw Error('Expected an image referenced in an ordinary note')
  const data = store.read(path)
  if (!Buffer.isBuffer(data)) throw Error('Image unavailable')
  return {path,mime,rev:rev(data),base64:data.toString('base64')}
}

export function viewReferences(settings:CustomView['settings']) {
  const {source,folder,sources = []} = settings
  if (!Array.isArray(sources)) throw Error('Expected a list of source paths')
  const paths = [source,folder,...sources].filter(p => p !== undefined && p !== '')
  for (const path of paths) {
    if (typeof path !== 'string') throw Error('Expected source paths')
    checkPath(path)
  }
  return paths as string[]
}

function newView(store:Store,path:string) {
  const name = viewName(path)
  if (!viewPath(path) || !name.trim() || name.trim() !== name || !ordinary(path))
    throw Error('Choose a view name and an ordinary folder')
  checkName(store.tree(),path)
  return name
}

export const codeRoot = (id:string) => '.space/views/' + id
const resources = {html:'index.html',css:'styles.css',js:'view.js',metadata:'view.md'}
type Files = Record<keyof typeof resources,string>
const keys = Object.keys(resources) as (keyof Files)[]
const revision = (files:Files) => rev(Buffer.from(JSON.stringify(keys.map(key => files[key]))))

function definition(id:string, text:string, path:string) {
  try {
    const view = parseMetadata(id,text)
    viewReferences(view.settings)
    return view
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Unsupported Space API version'))
      throw Error(error.message + ' Check ' + path)
    throw Error('Invalid view definition in ' + path)
  }
}

function movedSettings(settings:CustomView['settings'], targets:Map<string,string>) {
  const moved = (path:string) => targets.get(path) ?? path
  for (const key of ['source','folder']) {
    const path = settings[key]
    if (typeof path === 'string') settings[key] = moved(path)
  }
  if (Array.isArray(settings.sources)) settings.sources = settings.sources.map(moved)
}

function checkSource(source:Source,path:string) {
  if (source.api !== 1) throw Error('Unsupported Space API version in ' + path + '/view.md. Expected 1.')
  if (!source.html.trim() && !source.js.trim()) throw Error('Empty implementation at ' + path)
  for (const value of [source.html,source.css,source.js])
    if (value.includes('\0') || !value.isWellFormed()) throw Error('Invalid source text at ' + path)
}

function sourceEdits(id:string,source:Source,metadata:string,old?:Files) {
  const path = codeRoot(id)
  checkSource(source,path)
  const data = {...source,metadata}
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

type Variant = {path:string,implementation:string,settings:CustomView['settings']}

function variantEdit({path,implementation,settings}:Variant, name:string) {
  // A move into .space can hide a source. Keep its references readable so
  // undo and later moves can restore it, but only save ordinary sources.
  if (!viewReferences(settings).every(ordinary)) throw Error('Choose an ordinary source path')
  return {path,base:'absent',data:Buffer.from(serializeCustom({name,implementation,settings}))}
}

export class ViewCatalog {
  private store:Store
  private shipped:Map<string,string>
  private reserved:Set<string>

  constructor(store:Store, directory = join(import.meta.dirname,'../sdk/examples')) {
    this.store = store
    this.shipped = new Map(readdirSync(directory,{withFileTypes:true})
      .filter(entry => entry.isDirectory() && implementation.safeParse(entry.name).success)
      .map(entry => [entry.name,join(directory,entry.name)]))
    this.reserved = new Set(Array.from(this.shipped.keys(),id => id.toLowerCase()))
  }

  requireCustom(id:string) {
    if (!implementation.safeParse(id).success || this.reserved.has(id.toLowerCase()))
      throw Error('Choose a new implementation ID. Built-in views are read-only.')
  }

  private readFile(id:string, name:string) {
    const root = this.shipped.get(id)
    if (root) return readFileSync(join(root,name),'utf8')
    this.requireCustom(id)
    return readText(this.store,codeRoot(id) + '/' + name)
  }

  private metadata(id:string) {
    const path = (this.shipped.get(id) ?? codeRoot(id)) + '/view.md'
    return definition(id,this.readFile(id,resources.metadata),path)
  }

  private readSource(id:string):Source {
    const {html,css,js} = resources
    const source = {api:1,html:this.readFile(id,html),css:this.readFile(id,css),js:this.readFile(id,js)}
    checkSource(source,this.shipped.get(id) ?? codeRoot(id))
    return source
  }

  list() {
    const ids = [...this.shipped.keys()]
    for (const {path,dir} of this.store.tree()) {
      if (!dir || !path.startsWith('.space/views/')) continue
      const id = path.slice('.space/views/'.length)
      if (implementation.safeParse(id).success && !this.reserved.has(id.toLowerCase())) ids.push(id)
    }
    return ids.map(id => {
      try {
        const {name,icon} = this.metadata(id)
        return {implementation:id,name,icon}
      } catch {
        // Keep broken entries discoverable without loading any view code.
        return {implementation:id,name:id,icon:defaultIcon}
      }
    })
  }

  example(id:string) {
    if (!this.shipped.has(id)) throw Error('Expected a built-in view ID')
    return {...this.metadata(id),source:this.readSource(id)}
  }

  resolve(id:string,events:MoveEvent[]) {
    if (!this.shipped.has(id)) return this.metadata(id)
    const view = this.example(id)
    // The distributed defaults cannot be edited when a workspace source moves.
    if (viewReferences(view.settings).length) {
      for (const {moves} of events)
        movedSettings(view.settings,new Map(moves.map(move => [move.from,move.to])))
    }
    return view
  }

  read(path:string) {
    if (!viewPath(path)) throw Error('Saved view unavailable')
    const view = parseView(path,readText(this.store,path))
    viewReferences(view.settings)
    try {
      const metadata = this.metadata(view.implementation)
      view.viewName = metadata.name
      view.icon = metadata.icon
      if (this.shipped.has(view.implementation)) view.source = this.readSource(view.implementation)
    } catch (error) {
      // Keep the variant readable. A damaged installed view must never fall
      // through to the workspace loader, even if a local folder has its ID.
      if (this.shipped.has(view.implementation))
        view.installationError = error instanceof Error ? error.message : String(error)
    }
    return view
  }

  private workspaceFiles(id:string) {
    this.requireCustom(id)
    const {html,css,js} = this.readSource(id)
    const metadata = this.readFile(id,resources.metadata)
    definition(id,metadata,codeRoot(id) + '/view.md')
    return {html,css,js,metadata}
  }

  loadSource(id:string) {
    const files = this.workspaceFiles(id)
    const {html,css,js} = files
    return {html,css,js,api:1,rev:revision(files),variants:variants(this.store,id)}
  }

  saveView(args:Variant) {
    const name = newView(this.store,args.path)
    this.metadata(args.implementation)
    this.readSource(args.implementation)
    return {edits:[variantEdit(args,name)],implementation:args.implementation}
  }

  saveCustom(args:Variant & {source:Source,icon?:string}) {
    const {path,implementation:id,settings,source,icon} = args
    this.requireCustom(id)
    const name = newView(this.store,path)
    if (this.store.revision(codeRoot(id)) !== 'absent') throw Error('Implementation already exists. Choose a new ID.')
    checkName(this.store.tree(),codeRoot(id))
    const text = serializeMetadata({name,implementation:id,settings,icon},source.api)
    return {edits:[...sourceEdits(id,source,text),variantEdit(args,name)],implementation:id}
  }

  updateSource(id:string,base:string,source:Source) {
    const old = this.workspaceFiles(id)
    if (revision(old) !== base) throw Error('Shared code has changed. Check the latest version.')
    const edits = sourceEdits(id,source,old.metadata,old)
    if (!edits.length) throw Error('Shared code is unchanged')
    return {edits,implementation:id,variants:variants(this.store,id)}
  }
}

// Rewrite only structured fields. Preserve comments, extra settings and line endings.
referenceHandlers.push({
  accepts:path => viewMetadata(path) || allowed(path) && viewPath(path),
  repair(path,text,targets) {
    let settings, refs
    try {
      const view = viewMetadata(path) ? definition(path.split('/')[2],text,path) : parseView(path,text)
      settings = view.settings
      refs = viewReferences(settings)
    } catch { return {text,references:[]} }
    if (refs.some(p => targets.has(p))) {
      movedSettings(settings,targets)
      text = text.replace(/^- Settings: [^\r\n]*/m, () => '- Settings: ' + JSON.stringify(settings))
    }
    return {text,references:refs}
  }
})
