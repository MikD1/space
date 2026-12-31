import { csvLinkTarget } from '../shared/csv-links.ts'
import type { Binding } from '../shared/bridge.ts'

type Query = (name:string, args:Record<string, unknown>) => Promise<unknown>
type Table = {path:string, rev:string, header:string[], rows:string[][]}
type Row = Readonly<Record<string, string | undefined>>
type Fields = Record<string, string>
type Source = {path:string, rev:string, row:number, columns:Map<string, number>}

// Column names may themselves be "row", "path" or "__proto__". Keep position
// and revision off the public record, even after sorting across several tables.
const sources = new WeakMap<Row, Source>()
function origin(row:Row) {
  const ref = sources.get(row)
  if (!ref) throw Error('Use an original row from csv.open().')
  return ref
}

function source(item:Row) {
  const {path,rev,row} = origin(item)
  return {path,rev,row}
}

function column(table:Pick<Source,'columns'|'path'>, name:string) {
  const index = table.columns.get(name)
  if (index === undefined) throw Error(table.path + ': missing column "' + name + '".')
  if (index < 0) throw Error(table.path + ': repeated column "' + name + '".')
  return index
}

function link(item:Row, name:string) {
  const table = origin(item)
  if (!table.columns.has(name)) return
  column(table,name)
  const value = item[name]
  if (!value) return
  const path = csvLinkTarget(table.path,value)
  if (!path) throw Error(table.path + ': invalid file link in "' + name + '".')
  return path
}

function update(item:Row, values:Fields) {
  const ref = origin(item)
  if (!values || typeof values !== 'object' || Array.isArray(values))
    throw Error('Expected CSV fields by name.')
  const changes = []
  for (const [name,value] of Object.entries(values)) {
    const index = column(ref,name)
    if (typeof value !== 'string' || value.includes('\0') || !value.isWellFormed())
      throw Error(ref.path + ': expected text for "' + name + '".')
    if (value !== item[name]) changes.push({column:index,value})
  }
  if (changes.length) return {
    path:ref.path, base:ref.rev, edit:{kind:'updateRow' as const, row:ref.row, changes}
  }
}

export function createCsv(query:Query) {
  async function open(path:string, {required = []}:{required?:string[]} = {}) {
    if (!Array.isArray(required) || required.some(name => typeof name !== 'string'))
      throw Error('Expected a list of required column names.')
    const table = await query('csv',{path}) as Table
    const columns = new Map<string,number>()
    table.header.forEach((name,index) => columns.set(name,columns.has(name) ? -1 : index))
    for (const name of required) column({columns,path},name)
    const {rev} = table
    const rows = table.rows.map((cells,row) => {
      const item:Fields = Object.create(null)
      // Ambiguous optional headers have no named value. Never silently choose
      // the first or the last occurrence for a link or an edit.
      for (const [name,index] of columns) if (index >= 0) item[name] = cells[index]
      sources.set(item,{path,rev,row,columns})
      return Object.freeze(item) as Row
    })
    return {path,rev,header:table.header.slice(),rows}
  }
  return {open,source,link,update}
}

type Registry = {
  actions:Map<string,Binding>
  publish:()=>Promise<void>
  current:()=>boolean
  invoke:(event:Event,name:string)=>Promise<unknown>
  query:Query
  onError:(error:unknown)=>void
  subscribeFiles:(callback:(paths:ReadonlySet<string> | undefined)=>void)=>()=>void
  holdDraft:(disable:()=>void)=>()=>void
}
type Form = {
  button:HTMLButtonElement
  description:string
  values:()=>Fields | undefined
  input?:Element
  saved?:(result:unknown)=>void
}

// Use the same action list as the other controls, so typing in one form
// preserves the declarations for links, other editors and task rows.
export function createCsvSave(registry:Registry) {
  const {actions,publish,current,invoke,query,onError,subscribeFiles} = registry
  const editing = new Set<string>()
  return function csvSave(name:string, item:Row, {button,description,values,input,saved}:Form) {
    const {path,rev} = origin(item)
    if (!current()) throw Error('Use the refreshed view.')
    if (editing.has(name) || actions.has(name)) throw Error('Conflicting action name ' + name)
    editing.add(name)
    let turn = 0, closed = false, saving = false, checking = false
    let declaration:Binding | undefined

    function revoke() {
      button.disabled = true
      if (!declaration || actions.get(name) !== declaration) return
      declaration = undefined
      actions.delete(name)
      if (current()) void publish().catch(onError)
    }

    function disable() {
      if (closed) return
      closed = true
      editing.delete(name)
      unsubscribe()
      input?.removeEventListener('input',prepare)
      button.removeEventListener('click',save)
      revoke()
    }

    // A conflict disables the edit, but the form still contains unsaved text
    // until the author closes it. Keep protecting that text during a move.
    const release = registry.holdDraft(disable)
    function close() {
      disable()
      release()
    }

    function proposal() {
      const fields = values()
      return fields && update(item,fields)
    }

    async function prepare() {
      if (closed || saving || checking) return
      if (!current()) return disable()
      const version = ++turn
      button.disabled = true
      try {
        const args = proposal()
        if (!args) return revoke()
        if (actions.get(name) !== declaration) throw Error('Conflicting action name ' + name)
        declaration = {name,description,action:'editCsv',args}
        actions.set(name,declaration)
        await publish()
        if (!closed && version === turn && current()) button.disabled = false
      } catch (error) {
        if (closed || version !== turn || !current()) return
        revoke()
        onError(error)
      }
    }

    async function save(event:Event) {
      event.preventDefault()
      if (closed || button.disabled || saving || checking || !declaration) return
      if (!current()) return disable()
      const submitted = JSON.stringify(declaration.args)
      let result:unknown
      try {
        // Programmatic field changes can bypass input events. Require a new
        // click for any proposal other than the one the host accepted.
        if (actions.get(name) !== declaration || JSON.stringify(proposal()) !== submitted)
          return prepare()
        saving = true
        button.disabled = true
        result = await invoke(event,name)
      } catch (error) {
        if (closed) return
        disable()
        return onError(error)
      }
      if (closed) return
      // The form may have changed while the host was committing the edit.
      // Keep later input visible, but never apply it to a new revision.
      disable()
      try {
        if (JSON.stringify(proposal()) !== submitted)
          throw Error('Saved the earlier values. Review your newer edits against the updated record.')
        release()
        await saved?.(result)
      } catch (error) { onError(error) }
    }

    const unsubscribe = subscribeFiles(async paths => {
      if (closed || saving) return
      if (!current()) return disable()
      if (paths && !paths.has(path)) return
      checking = true
      const version = ++turn
      revoke()
      try {
        const file = await query('csv',{path}) as Table
        if (closed || version !== turn) return
        if (file.rev !== rev) throw Error(path + ' changed. Review the current record before saving.')
        checking = false
        await prepare()
      } catch (error) {
        if (closed || version !== turn) return
        disable()
        onError(error)
      }
    })
    input?.addEventListener('input',prepare)
    button.addEventListener('click',save)
    void prepare()
    return {prepare,close}
  }
}
