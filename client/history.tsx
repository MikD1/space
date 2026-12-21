import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronRight, FileDiff, FileText } from 'lucide-react'
import { diffLines } from 'diff'
import type { Row } from '../shared/model.ts'
import type { SpaceWindow } from './window.ts'
import './history.css'

type FileChange = { path: string, before: string | null, after: string | null }
type Scope = { scope?:string, expanded?:string[] }

function Diff({before,after,full=false}:{before:string|null, after:string|null, full?:boolean}) {
  const parts = diffLines(before ?? '', after ?? '', {maxEditLength:5000})
  if (!parts) return <p>Large change. Open each version separately.</p>
  return <pre className="lines">{parts.map((p,i) => {
    if (!full && !p.added && !p.removed) return null
    const text = p.value.replace(/\n$/, '').split('\n').map(line =>
      (p.added ? '+ ' : p.removed ? '− ' : '  ') + line + '\n').join('')
    return <span className={p.added ? 'added' : p.removed ? 'removed' : ''} key={i}>{text}</span>
  })}</pre>
}

function FileVersion({app,file,current}:{app:SpaceWindow,file:FileChange,current:string}) {
  const {path,before,after} = file
  const [mode,show] = useState<'previous'|'saved'|'compare'>()
  const [latest,setLatest] = useState<string|null>()
  const [error,setError] = useState('')
  const entry = app.data.tree.find(e => e.path === current)
  const isNote = /\.md$/i.test(current)
  useEffect(() => {
    if (mode !== 'compare') return
    let valid = true
    setLatest(undefined)
    setError('')
    if (!entry || entry.dir) { setLatest(null); return }
    void app.link.call<{text:string}>('read',{path:current})
      .then(({text}) => { if (valid) setLatest(text) })
      .catch(e => { if (valid) setError(e.message) })
    return () => { valid = false }
  }, [mode,current,entry?.rev])
  const version = before ?? after
  return <section className="file-version">
    <strong>{path}</strong>
    {entry && !entry.dir && isNote && <button className="action" onClick={e =>
      app.run(() => app.open(current, e.ctrlKey || e.metaKey))}>Open {current === path ? 'note' : current}</button>}
    {before !== null && <button aria-pressed={mode === 'previous'} onClick={() =>
      show(mode === 'previous' ? undefined : 'previous')}>Previous version</button>}
    {after !== null && <button aria-pressed={mode === 'saved'} onClick={() =>
      show(mode === 'saved' ? undefined : 'saved')}>Saved version</button>}
    {isNote && <button aria-pressed={mode === 'compare'} onClick={() =>
      show(mode === 'compare' ? undefined : 'compare')}><FileDiff/>Compare with current</button>}
    {!mode && <Diff before={before} after={after}/>}
    {mode === 'previous' && <pre className="lines">{before}</pre>}
    {mode === 'saved' && <pre className="lines">{after}</pre>}
    {mode === 'compare' && (error ? <p role="alert">{error}</p> : latest === undefined ? <p>Loading…</p> :
      <><small>{before === null ? 'Saved' : 'Previous'} version → {latest === null ? 'Missing file' : current}</small>
        <Diff before={version} after={latest} full/></>)}
  </section>
}

function Details({app,row}:{app:SpaceWindow,row:Row}) {
  const [files,update] = useState<FileChange[]>()
  const [error,setError] = useState('')
  useEffect(() => {
    let valid = true
    void app.link.call<FileChange[]>('detail',{id:row.id}).then(result => {if (valid) update(result)})
      .catch(e => {if (valid) setError(e.message)})
    return () => { valid = false }
  },[row.id])
  if (error) return <p role="alert">{error}</p>
  if (!files) return <p>Loading…</p>
  return files.map((file,i) => file.path === '.space/settings.md' && files.length > 1 ? null :
    <FileVersion app={app} file={file} key={file.path} current={row.currentPaths?.[i] ?? file.path}/>)
}

export function GroupButtons({app,rows}:{app:SpaceWindow,rows:Row[]}) {
  // An agent reversal has a receipt of its own. Its control always acts on
  // the original change and must not enter another assignment's undo group.
  const mixed = rows.some(row => row.inverse)
  rows = rows.filter(row => !row.inverse)
  if (!rows.length) return null
  const assignment = rows[0].assignment
  const applied = rows.filter(r => r.state === 'Applied').length
  const redo = rows.filter(r => r.redoGroup).length
  const disabled = app.busy || !app.link.connected
  function group(action:string) {
    app.run(async () => {
      await app.save()
      await app.mutate(action, {assignment})
    })
  }
  return <>
    {applied > 0 && <button className="action" disabled={disabled} onClick={() => group('undoGroup')}>{mixed ? 'Undo '+applied+' edits' : 'Undo all'}</button>}
    {redo > 0 && <button className="action" disabled={disabled} onClick={() => group('redoGroup')}>
      Redo {redo === rows.length ? 'all' : redo}</button>}
  </>
}

export function ChangeLine({app,row,open,toggle}:{app:SpaceWindow,row:Row,open:boolean,toggle:()=>void}) {
  const moved = row.moves?.[0]
  const label = moved ? moved.from + ' → ' + moved.to : row.paths[0] ?? row.action
  return <div className="change-line">
    <header>
      <button className="disclose" aria-expanded={open} onClick={toggle}>
        <ChevronRight/><span>{label}{row.paths.length > 1 && !moved && ' + ' + (row.paths.length - 1)}
          <small>{row.action} · {row.origin} · {new Date(row.time).toLocaleString('en')}
            {row.state !== 'Applied' && ' · ' + row.state}</small></span>
      </button>
      {row.state !== 'Kept' && <button className="action" disabled={app.busy || !app.link.connected}
        onClick={() => app.reverse(row)}>{row.state === 'Applied' ? 'Undo' : 'Redo'}</button>}
    </header>
    {open && !!row.variants?.length && <p>Shared by {row.variants.join(', ')}</p>}
    {open && <Details app={app} row={row}/>}
  </div>
}

export function HistoryView({app}:{app:SpaceWindow}) {
  const page = app.page!
  const settings = (page.settings ??= {}) as Scope
  const scope = settings.scope ?? ''
  const expanded = new Set(settings.expanded)
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { if (ref.current) ref.current.scrollTop = page.scroll }, [page.id])
  const groups = new Map<string,Row[]>()
  const choices = new Set(app.data.tree.filter(e => !e.dir && /\.md$/i.test(e.path)).map(e => e.path))
  for (const row of app.data.history) {
    const paths = row.currentPaths ?? row.paths
    for (const path of paths) if (/\.md$/i.test(path)) choices.add(path)
    if (scope && !paths.includes(scope) && !row.paths.includes(scope)) continue
    const key = row.assignment ? 'group-' + row.assignment : row.id
    if (!groups.has(key)) groups.set(key,[])
    groups.get(key)!.push(row)
  }
  function toggle(key:string) {
    if (expanded.has(key)) expanded.delete(key)
    else expanded.add(key)
    settings.expanded = [...expanded]
    app.changed()
  }
  const line = (row:Row) => <ChangeLine key={row.id} app={app} row={row}
    open={expanded.has(row.id)} toggle={() => toggle(row.id)}/>
  return <div className="scroll history" ref={ref} onScroll={e => page.scroll = e.currentTarget.scrollTop}>
    <div className="timeline">
      <header><h1>Change history</h1>
        <label><FileText/><select value={scope} aria-label="History scope" onChange={event => {
          settings.scope = event.target.value
          app.changed()
        }}>
          <option value="">All notes</option>
          {[...choices].sort().map(path => <option key={path}>{path}</option>)}
        </select></label>
      </header>
      {!groups.size && <p>No changes yet</p>}
      {[...groups].map(([key,rows]) => {
        const first = rows[0]
        if (!first.assignment) return line(first)
        const all = app.data.history.filter(r => r.assignment === first.assignment)
        return <section key={key} className="change-line">
          <header><button className="disclose" aria-expanded={expanded.has(key)} onClick={() => toggle(key)}>
            <ChevronRight/><span>Codex · {rows.length} {rows.length === 1 ? 'change' : 'changes'}
              <small>{first.paths[0]} · {new Date(first.time).toLocaleString('en')}</small></span>
          </button>
          {all.length === rows.length && <GroupButtons rows={all} app={app}/>}</header>
          {expanded.has(key) && rows.map(line)}
        </section>
      })}
    </div>
  </div>
}
