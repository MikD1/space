import { createCollections, type Query } from './collections.ts'
import { createCsv } from './csv.ts'
import { fileActions } from './files.ts'

export type Refresh = {
  paths:string[], notes:boolean | string[], index:boolean, reset:boolean, metadata?:string[]
  folders?:{direct:Set<string>, recursive:Set<string>}
}
type Subscribe = (callback:(event:Refresh)=>void) => () => void
type Entry = {name:string, path?:string, folder?:string, recursive?:boolean, result:Promise<unknown>}
type Watch<T> = {
  load:(data:ReturnType<typeof readers>, signal:AbortSignal)=>T | Promise<T>
  render:(value:T, signal:AbortSignal)=>void | Promise<void>
  error?:(error:unknown)=>void
}

function readers(query:Query, signal?:AbortSignal) {
  return {
    query:(name:string,args:Record<string,unknown> = {}) => query(name,args),
    csv:createCsv(query),
    ...createCollections(query,signal)
  }
}

export function createData(query:Query, subscribe:Subscribe) {
  function watch<T>({load,render,error = console.error}:Watch<T>) {
    const cache = new Map<string,Entry>()
    let used = new Set<string>()
    let noteFolders:((path:string)=>boolean)[] = []
    let controller:AbortController|undefined
    let stopped = false

    async function run() {
      if (stopped) return
      const previous = controller
      controller = new AbortController()
      const {signal} = controller
      previous?.abort()
      if (signal.aborted) return
      used = new Set()
      noteFolders = []
      // Register reads before waiting. A source may change while its first
      // request is in flight, or be created after the request was rejected.
      const tracked:Query = async (name,args,includes) => {
        signal.throwIfAborted()
        if (name === 'sources') noteFolders.push(includes ?? (()=>true))
        const key = JSON.stringify([name,args])
        used.add(key)
        let entry = cache.get(key)
        if (!entry) {
          const path = typeof args.path === 'string' ? args.path : undefined
          // Raw data.query('files') can omit the same defaults as files.list().
          const folder = name === 'files' ? (typeof args.folder === 'string' ? args.folder : '') : undefined
          entry = {name,path,folder,recursive:args.recursive !== false,result:query(name,args)}
          cache.set(key,entry)
        }
        const value = await entry.result
        signal.throwIfAborted()
        // A view may sort or otherwise mutate a result during rendering.
        return structuredClone(value)
      }
      try {
        const value = await load(readers(tracked,signal),signal)
        if (!signal.aborted) await render(value,signal)
      } catch (cause) {
        if (!signal.aborted) error(cause)
      } finally {
        if (!signal.aborted) {
          for (const key of cache.keys()) if (!used.has(key)) cache.delete(key)
        }
      }
    }

    function refresh() {
      cache.clear()
      return run()
    }

    const unsubscribe = subscribe(({paths,notes,index,reset,folders,metadata}) => {
      if (reset) return void refresh()
      const membership = Array.isArray(notes) ? notes.length > 0 : notes
      if (!paths.length && !membership && !index && !folders && !metadata) return
      const changed = new Set(paths)
      const stats = new Set(metadata)
      let reload = noteFolders.some(includes => Array.isArray(notes) ? notes.some(includes) : notes)
      for (const [key,entry] of cache) {
        if (entry.name === 'sources') {
          // A future load may request a different folder.
          if (membership) cache.delete(key)
          continue
        }
        const stale = entry.folder !== undefined
          ? folders?.[entry.recursive ? 'recursive' : 'direct'].has(entry.folder)
          : entry.path !== undefined ? changed.has(entry.path) || (entry.name === 'stat' && stats.has(entry.path)) : index
        if (stale) {
          cache.delete(key)
          if (used.has(key)) reload = true
        }
      }
      if (reload) void run()
    })
    void run()
    return {
      refresh,
      stop() {
        if (stopped) return
        stopped = true
        controller?.abort()
        cache.clear()
        used.clear()
        noteFolders = []
        unsubscribe()
      }
    }
  }

  const {files,notes,tasks} = createCollections(query)
  return {csv:createCsv(query),files:{...files,...fileActions},notes,tasks,watch}
}
