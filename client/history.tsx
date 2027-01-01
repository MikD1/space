import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, FileDiff, FileText, FolderClosed, Pencil, Redo2, Undo2 } from 'lucide-react'
import { diffLines } from 'diff'
import { addDays, localDate } from '../shared/markdown.ts'
import type { Row } from '../shared/model.ts'
import type { FileChange, Note } from '../shared/api.ts'
import { indexedNote } from '../shared/search.ts'
import { markdownPath } from '../shared/tabs.ts'
import { dateLabel, useLocalDay } from './editor.tsx'
import { title, type SpaceWindow } from './window.ts'
import './history.css'

type Side = 'before'|'after'
type Preview = { path:string, base:string, source:string, side:Side, text:string }
type Scope = { scope?:string, expanded?:string[] }

export function historyDay(day:string,today:string) {
  return day === addDays(today,-1) ? 'Yesterday' : dateLabel(day,today)
}

const clock = new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit'})
function Time({value}:{value:string}) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return <time dateTime={value} title={date.toLocaleString('en')}>{clock.format(date)}</time>
}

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

function unsettled(app:SpaceWindow,path:string) {
  const draft = app.drafts.get(path)
  return draft && (draft.text !== draft.saved || draft.conflict !== undefined)
}

function Restore({app,row,preview,current,close}:{
  app:SpaceWindow,row:Row,preview:Preview,current:string,close:()=>void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [failure,setFailure] = useState('')
  const {path,base,side,text,source} = preview
  const stale = current !== path || app.data.tree.find(e => e.path === path)?.rev !== base
  const blocked = failure || (stale ? 'This note changed. Close this preview and compare with current again.' :
    unsettled(app,path) ? 'Resolve the open draft before restoring this version.' : '')
  useLayoutEffect(() => {ref.current!.showModal()},[])
  function confirm() {
    app.run(async () => {
      try {
        if (unsettled(app,path)) throw Error('Resolve the open draft before restoring this version.')
        await app.mutate('restore',{id:row.id,source,side,path,base})
        ref.current?.close()
      } catch (e) { setFailure(e instanceof Error ? e.message : String(e)) }
    })
  }
  return <dialog ref={ref} className="restore-note" aria-label="Restore version" onClose={close}>
    <h2>Restore version?</h2>
    <p>Replace the text in <b>{path}</b> with the version {side === 'before' ? 'just before' : 'from'}{' '}
      {new Date(row.time).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'medium'})}?
      The current text stays in Change history.</p>
    <pre>{text || '(Empty note)'}</pre>
    {blocked && <p role="alert">{blocked}</p>}
    <footer>
      <button onClick={() => ref.current?.close()}>Cancel</button>
      <button className="action" disabled={!!blocked || app.busy || !app.link.connected}
        onClick={confirm}>Restore version</button>
    </footer>
  </dialog>
}

function FileVersion({app,file,current,row,card}:{
  app:SpaceWindow,file:FileChange,current:string,row:Row,card:boolean
}) {
  const {path,before,after,restoreUnavailable} = file
  const [selected,select] = useState<Side>()
  const [compare,setCompare] = useState(false)
  const [latest,setLatest] = useState<Note>()
  const [error,setError] = useState('')
  const [preview,setPreview] = useState<Preview>()
  const entry = app.data.tree.find(e => e.path === current)
  const exists = entry && !entry.dir
  const isNote = markdownPath(current)
  const restorable = !card && !row.inverse && indexedNote(path) && indexedNote(current)
  // Avoid reading every linked note when a folder move is expanded.
  const read = compare || restorable && !restoreUnavailable && (!!selected || row.paths.length === 1)
  useEffect(() => {
    let valid = true
    setLatest(undefined)
    setError('')
    if (!read || !exists || !app.link.connected) return
    void app.link.note(current)
      .then(note => { if (valid) setLatest(note) })
      .catch(e => { if (valid) setError(e.message) })
    return () => { valid = false }
  }, [read,exists,current,entry?.rev,app.link.connected])
  const disk = latest && latest.path === current && latest.rev === entry?.rev ? latest : undefined
  const side = selected ?? (compare && before !== null || after === null ? 'before' : 'after')
  const version = file[side]
  function show(next:Side) {
    select(!compare && selected === next ? undefined : next)
    setCompare(false)
  }
  return <section className="file-version">
    <strong><FileText/>{path}</strong>
    <div className="version-controls">
      {exists && isNote && <button className="action" onClick={e =>
        app.run(() => app.open(current, e.ctrlKey || e.metaKey))}>Open {current === path ? 'note' : current}</button>}
      {before !== null && <button aria-pressed={selected === 'before'} onClick={() => show('before')}>Previous version</button>}
      {after !== null && <button aria-pressed={selected === 'after'} onClick={() => show('after')}>Saved version</button>}
      {isNote && <button aria-pressed={compare} onClick={() => {
        if (card) select(undefined)
        setCompare(!compare)
      }}><FileDiff/>Compare with current</button>}
    </div>
    {!compare && (selected ? <pre className="lines">{version}</pre> : <Diff before={before} after={after}/>)}
    {error && <p role="alert">{error}</p>}
    {compare && !error && (exists && !disk ? <p>Loading…</p> :
      <><small>{side === 'after' ? 'Saved' : 'Previous'} version → {exists ? current : 'Missing file'}</small>
        <Diff before={version} after={disk?.text ?? null} full/></>)}
    {restorable && version !== null && <div className="restore-controls">
      {restoreUnavailable ? <small>{restoreUnavailable}</small> : !exists ? <small>Note unavailable.</small> :
        unsettled(app,current) ? <small>Resolve the open draft before restoring this version.</small> :
        disk && (disk.text === version ? <small>Current text</small> :
          <button className="action" disabled={app.busy || !app.link.connected} onClick={() =>
            setPreview({path:current,base:disk.rev,source:path,side,text:version})}>Restore version</button>)}
    </div>}
    {preview && <Restore app={app} row={row} preview={preview} current={current} close={() => setPreview(undefined)}/>}
  </section>
}

function Details({app,row,card}:{app:SpaceWindow,row:Row,card:boolean}) {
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
  return files.map((file,i) => file.path === '.space/settings.json' && files.length > 1 ? null :
    <FileVersion app={app} row={row} card={card} file={file} key={file.path} current={row.currentPaths?.[i] ?? file.path}/>)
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
    {applied > 0 && <button className="action" disabled={disabled} onClick={() => group('undoGroup')}>
      <Undo2/>{mixed ? 'Undo '+applied+' edits' : 'Undo all'}</button>}
    {redo > 0 && <button className="action" disabled={disabled} onClick={() => group('redoGroup')}>
      <Redo2/>Redo {redo === rows.length ? 'all' : redo}</button>}
  </>
}

export function ChangeLine({app,row,open,toggle,card=false}:{
  app:SpaceWindow,row:Row,open:boolean,toggle:()=>void,card?:boolean
}) {
  const moved = row.moves?.[0]
  const label = moved ? moved.from + ' → ' + moved.to : row.paths[0] ?? row.action
  const path = moved?.to ?? row.paths[0]
  const Glyph = row.dirsAfter?.includes(path) || row.dirsBefore?.includes(path) ? FolderClosed :
    ['editText','replace','patch','task','restore','editCsv'].includes(row.action) ? Pencil : FileText
  const action = row.action === 'setModel' ? 'Set Codex default' :
    row.action === 'editCsv' ? 'Edit CSV' : row.action === 'downloadAttachment' ? 'Download attachment' :
    row.action === 'editText' ? 'Edit text' : row.action === 'pasteImage' ? 'Paste image' : row.action
  const info = action + ' · ' + row.origin
  const extra = row.paths.length > 1 && !moved && ' + ' + (row.paths.length - 1)
  const state = row.state !== 'Applied' && ' · ' + row.state
  return <div className="change-line">
    <header>
      <button className="disclose" aria-expanded={open} onClick={toggle}
        title={card ? info + ' · ' + new Date(row.time).toLocaleString('en') : undefined}>
        {card ? <><Glyph/><span>{path ? title(path) : row.action}{extra}{state}
          <small>{!moved && action + ' · '}{label}</small></span></> :
          <><ChevronRight/><span>{label}{extra}
            <small>{info} · <Time value={row.time}/>{state}</small></span></>}
      </button>
      {row.state !== 'Kept' && <button className="action" disabled={app.busy || !app.link.connected}
        onClick={() => app.reverse(row)}>{row.state === 'Applied' ? 'Undo' : 'Redo'}</button>}
    </header>
    {open && <div className="revision-files">
      {!!row.variants?.length && <p>Shared by {row.variants.join(', ')}</p>}
      <Details app={app} row={row} card={card}/>
    </div>}
  </div>
}

export function HistoryView({app}:{app:SpaceWindow}) {
  const today = useLocalDay()
  const page = app.page!
  const settings = (page.settings ??= {}) as Scope
  const scope = settings.scope ?? ''
  const expanded = new Set(settings.expanded)
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { if (ref.current) ref.current.scrollTop = page.scroll }, [page.id])
  const groups = new Map<string,Row[]>()
  const partial = new Set<string>()
  const choices = new Set(app.data.tree.filter(e => !e.dir && markdownPath(e.path)).map(e => e.path))
  for (const row of app.data.history) {
    const paths = row.currentPaths ?? row.paths
    for (const path of paths) if (markdownPath(path)) choices.add(path)
    if (scope && !paths.includes(scope)) {
      if (row.assignment) partial.add(row.assignment)
      continue
    }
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
  let day = ''
  return <div className="scroll history" ref={ref} onScroll={e => page.scroll = e.currentTarget.scrollTop}>
    <div className="timeline">
      <h1 aria-label="Change history">
        <label title={scope || 'Filter by note'}>
          <span>{scope ? scope.replace(/\.md$/i,'') : 'All notes'}</span><ChevronDown/>
          <select value={scope} aria-label="History scope" onChange={event => {
            settings.scope = event.target.value
            ref.current!.scrollTop = 0
            app.changed()
          }}>
            <option value="">All notes</option>
            {[...choices].sort().map(path => <option key={path}>{path}</option>)}
          </select>
        </label>
      </h1>
      {!groups.size && <p>No changes yet</p>}
      {[...groups].map(([key,rows]) => {
        const first = rows[0]
        const previous = day
        day = localDate(new Date(first.time))
        return <Fragment key={key}>
          {day !== previous && <h2>{historyDay(day,today)}</h2>}
          {!first.assignment ? line(first) : <section className="change-line">
            <header><button className="disclose" aria-expanded={expanded.has(key)} onClick={() => toggle(key)}>
              <ChevronRight/><span>Codex · {rows.length} {rows.length === 1 ? 'change' : 'changes'}
                <small>{first.paths[0]} · <Time value={first.time}/></small></span>
            </button>
            {!partial.has(first.assignment) && <GroupButtons rows={rows} app={app}/>}</header>
            {expanded.has(key) && <div className="revision-files">{rows.map(line)}</div>}
          </section>}
        </Fragment>
      })}
    </div>
  </div>
}
