import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BookmarkPlus, Calendar, FileText, Folder, Group, ListFilter, RotateCcw } from 'lucide-react'
import type { Coverage as Scope, TasksResult } from '../shared/search.ts'
import { defaults, filters as schema, type Filters } from '../shared/tasks.ts'
import { dateLabel, DateControls, useLocalDay } from './editor.tsx'
import { join, parent, regular, title, viewPath, type SpaceWindow } from './window.ts'
import { taskControls } from '../sdk/task.ts'
import './tasks.css'

type Item = TasksResult['items'][number]
const key = (item: Item) => item.path + ':' + item.box
const directories = (app: SpaceWindow) => app.data.tree.filter(e => e.dir && regular(e)).map(e => e.path).sort()
const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

export function Coverage({app, coverage}: {app: SpaceWindow, coverage: Scope}) {
  if (!coverage.partial) return null
  return <div className="index-coverage" role="status">
    {coverage.indexing && <span>Indexing… Results may be incomplete. {coverage.indexed} of {coverage.total}</span>}
    {!!coverage.skipped.length && <details>
      <summary>Incomplete results · {coverage.skipped.length} skipped</summary>
      <ul>{coverage.skipped.map(path => <li key={path}>{path}</li>)}</ul>
      <button className="action" disabled={app.busy || !app.link.connected}
        onClick={() => app.run(async () => { await app.link.call('retryIndex') })}>Retry</button>
    </details>}
  </div>
}

function SaveView({app, filters, close}: {app: SpaceWindow, filters: Filters, close: () => void}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState('')
  useEffect(() => { ref.current!.showModal() }, [])
  return <dialog ref={ref} className="save-view" aria-label="Save view" onClose={close}>
    <h2>Save view</h2>
    <form onSubmit={e => {
      e.preventDefault()
      const fields = new FormData(e.currentTarget)
      const name = String(fields.get('name')).trim().replace(/\.view\.md$/i,'')
      if (!name || /^[.]|[\\/:*?"<>|]/.test(name)) {setError('Choose a valid name.'); return}
      const path = join(String(fields.get('folder')), name + '.view.md')
      app.run(async () => {
        try {
          await app.mutate('saveView', {path, filters})
          await app.open(path)
        } catch (e) { setError(String(e)) }
      })
    }}>
      <label>Name<input name="name" required autoFocus autoComplete="off" placeholder="View name"/></label>
      <label>Folder<select name="folder" defaultValue={parent(app.page!.path)}>
        <option value="">Workspace root</option>
        {directories(app).map(dir => <option key={dir}>{dir}</option>)}
      </select></label>
      <p>{filters.folder || 'Entire workspace'} · {filters.date} · {filters.status} · Group by {filters.group.toLowerCase()}</p>
      {error && <p role="alert">{error}</p>}
      <footer>
        <button type="button" onClick={close}>Cancel</button>
        <button type="submit" className="action" disabled={app.busy}>Save</button>
      </footer>
    </form>
  </dialog>
}

function Toolbar({app, filters}: {app: SpaceWindow, filters: Filters}) {
  const [save, setSave] = useState(false)
  const saved = viewPath(app.page!.path)
  const folders = directories(app)
  if (filters.folder && !folders.includes(filters.folder)) folders.push(filters.folder)
  const controls = [
    {key: 'folder', label: 'Source', icon: Folder, options: ['', ...folders]},
    {key: 'date', label: 'Due date', icon: Calendar, options: schema.shape.date.options},
    {key: 'status', label: 'Status', icon: ListFilter, options: schema.shape.status.options},
    {key: 'group', label: 'Group by', icon: Group, options: schema.shape.group.options}
  ] as const
  return <>
    <header>
      <h1>{title(app.page!.path)}</h1>
      <button className="action" onClick={() => setSave(true)}><BookmarkPlus/>Save view</button>
    </header>
    <div className="task-filters">
      {controls.map(({key,label,icon:Glyph,options}) =>
        <label key={key} title={label}>
          <Glyph/>{key === 'group' && 'By'}
          <select aria-label={label} value={filters[key]}
            onChange={event => app.setFilters({...filters, [key]: event.target.value})}>
            {options.map(value => <option key={value} value={value}>{value || 'Entire workspace'}</option>)}
          </select>
        </label>
      )}
    </div>
    {saved && <div className="saved-options">
      <button onClick={() => app.run(() => app.resetFilters())}><RotateCcw/>Restore saved filters</button>
      <button onClick={() => app.run(() => app.open(':tasks'))}>Return to built-in Tasks</button>
    </div>}
    {save && <SaveView app={app} filters={filters} close={() => setSave(false)}/>}
  </>
}

function TaskRow({app, item, filters}: {app: SpaceWindow, item: Item, filters: Filters}) {
  const page = app.page!
  const {path, done, rev, box, text, heading} = item
  const controls = taskControls(item)
  return <div className={'task-line' + (page.focusTask === key(item) ? ' source-hit' : '')}>
    <input type="checkbox" checked={done} aria-label={controls.label}
      disabled={app.busy || !app.link.connected} onChange={() => app.changeTask(path, rev, box, controls.toggle)}/>
    <button className="task-source" title={path} aria-label={text} onClick={e => {
      const extra = e.ctrlKey || e.metaKey
      app.run(async () => {
        const disk = await app.link.call<{rev:string}>('read', {path})
        if (disk.rev !== rev) throw Error('Task changed. Review the refreshed list.')
        page.focusTask = key(item)
        await app.open(path, extra, controls.source)
      })
    }}>
      <span>{text || 'Untitled task'}</span>
      <small>
        {filters.group !== 'Note' && path.replace(/\.md$/i,'')}
        {filters.group !== 'Note' && filters.group !== 'Heading' && heading && ' · '}
        {filters.group !== 'Heading' && heading}
      </small>
    </button>
    <DateControls key={JSON.stringify([path,rev,box])} task={item} showEmpty={filters.date === 'Any date'}
      change={edit => app.changeTask(path, rev, box, edit)}/>
  </div>
}

function groupItems(items: Item[], group: Filters['group']) {
  const groups = new Map<string, Item[]>()
  for (const item of items) {
    const key = group === 'Note' ? item.path : group === 'Heading' ? item.heading : item.due ?? ''
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(item)
  }
  return [...groups].sort(([a],[b]) => !a ? 1 : !b ? -1 : a.localeCompare(b))
}

export function Tasks({app}: {app: SpaceWindow}) {
  const page = app.page!
  const filters = page.settings?.filters ?? defaults
  const filterKey = JSON.stringify(filters)
  const day = useLocalDay()
  const host = useRef<HTMLDivElement>(null)
  const queryKey = day + filterKey
  const [response, setResult] = useState<{key:string, result:TasksResult}>()
  const result = response?.key === queryKey ? response.result : undefined
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const pages = page.taskPages ?? 1

  useEffect(() => {
    if (!app.link.connected || page.viewError) return
    let valid = true
    const refresh = async () => {
      const args = {filters, timezone: timezone(), now: new Date().toISOString(), limit: 100}
      let list = await app.link.call<TasksResult>('tasks', args)
      for (let i = 1; valid && i < pages && list.next !== undefined; i++) {
        const more = await app.link.call<TasksResult>('tasks', {...args, cursor: list.next})
        list = {...more, items: list.items.concat(more.items)}
      }
      if (valid) setResult({key:queryKey, result: list})
    }
    setLoading(true)
    setError('')
    void refresh().catch(e => { if (valid) setError(e.message) }).finally(() => { if (valid) setLoading(false) })
    return () => { valid = false }
  }, [app, app.data, app.link.connected, app.link.indexVersion, day, filterKey, pages, page.viewError])

  useLayoutEffect(() => {
    if (result && host.current) host.current.scrollTop = page.scroll
  }, [page, result, filterKey])

  if (page.viewError) return <div className="note scroll">
    <h1>{title(page.path)}</h1>
    <p role="alert">{page.viewError}</p>
    <button className="action" onClick={() => app.run(() => app.resetFilters())}>Retry</button>
    <button onClick={() => app.run(() => app.open(':tasks'))}>Open Tasks</button>
  </div>
  const group = filters.group
  return <div className="scroll task-list" ref={host} onScroll={e => {page.scroll = e.currentTarget.scrollTop}}>
    <div className="note">
      <Toolbar app={app} filters={filters}/>
      {error && <p role="alert">{error}</p>}
      {!result && !error && <p role="status">Loading tasks…</p>}
      {result && <>
        <Coverage app={app} coverage={result.coverage}/>
        {!error && !result.coverage.partial && !result.items.length && <div className="empty-tasks">
          <p>No tasks match these filters.</p>
          <button className="action" onClick={() => app.setFilters({...defaults, date:'Any date', status:'All tasks'})}>
            Show all tasks
          </button>
        </div>}
        {groupItems(result.items, group).map(([name, tasks]) =>
          <section key={name}>
            <h2>{group === 'Note' ? <><FileText/>{title(name)} <small>{parent(name)}</small></> :
              group === 'Heading' ? name || 'No heading' : name ? dateLabel(name) : 'No due date'}</h2>
            {tasks.map(item => <TaskRow key={key(item)} item={item} app={app} filters={filters}/>)}
          </section>
        )}
        {result.next !== undefined && <button className="action" disabled={loading} onClick={() => {
          page.taskPages = pages + 1
          app.changed()
        }}>Load more tasks</button>}
      </>}
    </div>
  </div>
}
