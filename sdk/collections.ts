import type { FileListArgs, FileListResult } from '../shared/api.ts'
import type { Coverage, TasksResult } from '../shared/search.ts'
import type { Filters } from '../shared/tasks.ts'

type NoteOptions = {folder?:string, recursive?:boolean, text?:boolean}
type TaskOptions = Partial<Filters> & {timezone?:string, now?:string, note?:string, heading?:string, due?:string}
type Note = {path:string, rev?:string, text?:string}
type Failure = {path:string, message:string}

// The predicate is local to the watch. The bridge receives only the ordinary
// sources query, even when several collections share the same directory list.
export type Query = (name:string, args:Record<string,unknown>, includes?:(path:string)=>boolean) => Promise<unknown>

export function createCollections(query:Query, signal?:AbortSignal) {
  function files({folder='',recursive=true}:FileListArgs = {}) {
    return query('files',{folder,recursive}) as Promise<FileListResult>
  }

  async function notes({folder='',recursive=true,text=false}:NoteOptions = {}):Promise<{items:Note[], errors:Failure[]}> {
    const prefix = folder ? folder + '/' : ''
    const includes = (path:string) => path.startsWith(prefix) && (recursive || !path.slice(prefix.length).includes('/'))
    const sources = await query('sources',{},includes) as {notes:string[]}
    const paths = sources.notes.filter(includes)
    if (!text) return {items:paths.map(path => ({path})), errors:[]}

    // Keep source order even when reads finish out of order or a note vanishes.
    const results: (Note | Failure)[] = []
    let next = 0
    async function read() {
      while (next < paths.length) {
        signal?.throwIfAborted()
        const index = next++, path = paths[index]
        try {
          results[index] = await query('read',{path}) as Note
        } catch (error) {
          signal?.throwIfAborted()
          results[index] = {path,message:error instanceof Error ? error.message : String(error)}
        }
      }
    }
    await Promise.all(Array.from({length:Math.min(paths.length,5)},read))
    const items:Note[] = [], errors:Failure[] = []
    for (const result of results) {
      if ('message' in result) errors.push(result)
      else items.push(result)
    }
    return {items,errors}
  }

  async function tasks({folder='',date='Any date',status='All tasks',group='Note',
    timezone=Intl.DateTimeFormat().resolvedOptions().timeZone, now, note, heading, due}:TaskOptions = {}) {
    // A paged relative-date query should use the same day across midnight.
    if (date === 'Today' || date === 'Tomorrow') now ??= new Date().toISOString()
    const args = {filters:{folder,date,status,group},timezone,now,note,heading,due,limit:200}
    const items:TasksResult['items'] = []
    const skipped = new Set<string>()
    let cursor:number|undefined, coverage:Coverage|undefined
    do {
      const page = await query('tasks',{...args,cursor}) as TasksResult
      items.push(...page.items)
      for (const path of page.coverage.skipped) skipped.add(path)
      coverage = {
        ...page.coverage,
        partial:page.coverage.partial || !!coverage?.partial,
        indexing:page.coverage.indexing || !!coverage?.indexing
      }
      cursor = page.next
    } while (cursor !== undefined)
    coverage.skipped = [...skipped]
    return {items,coverage}
  }

  return {files:{list:files},notes:{list:notes},tasks:{list:tasks}}
}
