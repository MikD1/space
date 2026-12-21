import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowLeft, ArrowRight, BookOpen, FileText, ListChecks, Search, History, MessageSquare, PanelLeftOpen,
  PanelRightClose, Pencil, Plus, Save, X
} from 'lucide-react'
import type { Row } from '../shared/model.ts'
import { SpaceWindow, narrow, notePath, regular, pageTitle, viewPath } from './window.ts'
import { Files, Icon, start, closePanel } from './files.tsx'
import { HistoryView } from './history.tsx'
import { SearchSpace } from './search.tsx'
import { CustomPane, ChooseCustom } from './custom.tsx'
import { Tasks } from './tasks.tsx'
import { Editor } from './editor.tsx'
import './style.css'

const app = new SpaceWindow()

function Modal({name, children}: {name: string, children: ReactNode}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  return <dialog ref={ref} aria-label={name} onClose={() => {
    app.confirmation?.answer(false)
    app.dialog = undefined
    app.changed()
  }}>
    <header>
      <h2>{name}</h2>
      <Icon label="Close" icon={X} click={() => ref.current!.close()}/>
    </header>
    {app.error && <p role="alert">{app.error}</p>}
    {children}
  </dialog>
}

function Confirm() {
  const {targets, references, answer} = app.confirmation!
  const root = targets.reduce((a,b) => a.path.length <= b.path.length ? a : b)
  const folders = targets.filter(t => t.dir && t !== root).length
  const notes = targets.filter(t => !t.dir && notePath(t.path)).length
  const others = targets.filter(t => !t.dir && !notePath(t.path)).length
  return <Modal name="Confirm deletion">
    <strong>Delete {root.path}?</strong>
    {(root.dir || targets.length > 1) && <details>
      <summary>Contents · {folders} folders · {notes} notes · {others} other files</summary>
      <ul>{targets.map(t => <li key={t.path}>{t.path}</li>)}</ul>
    </details>}
    {references.length ? <>
      <p>Links from these notes will stop working</p>
      <ul>{references.map(path => <li key={path}>{path}</li>)}</ul>
    </> : <p>No incoming references found.</p>}
    <footer>
      <button onClick={() => answer(false)}>Cancel</button>
      <button className="danger" onClick={() => answer(true)}>Delete</button>
    </footer>
  </Modal>
}

function Conflict() {
  const draft = app.draft!
  const disk = draft.conflict
  return <Modal name="Compare">
    <h3>On disk</h3><pre>{disk?.text ?? 'Missing file'}</pre>
    <h3>Unsaved draft</h3><pre>{draft.text}</pre>
    <button onClick={() => {
      if (disk) Object.assign(draft, disk, {saved: disk.text, conflict: undefined})
      else draft.text = draft.saved
      app.error = ''
      app.dialog = undefined
      app.changed()
      void app.link.refresh()
    }}>Discard draft</button>
    {disk && <button onClick={() => {
      draft.rev = disk.rev
      draft.saved = disk.text
      draft.conflict = undefined
      app.dialog = undefined
      app.run(() => app.save())
    }}>Save draft over disk</button>}
  </Modal>
}

function Reversal({row}: {row: Row}) {
  return row.state === 'Kept' ? <span>Kept</span> :
    <button className="action" disabled={app.busy || !app.link.connected} onClick={() => app.reverse(row)}>
      {row.state === 'Undone' ? 'Redo' : 'Undo'}
    </button>
}

function Divider({panel}: {panel: 'files' | 'chat'}) {
  const label = panel === 'files' ? 'Resize Files' : 'Resize Chat'
  const width = (x: number) => panel === 'files' ? x : innerWidth - x
  return <div role="separator" aria-label={label} title={label} aria-orientation="vertical" tabIndex={0}
    className="divider"
    onDoubleClick={() => app.resize(panel, 0)}
    onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
    onPointerMove={e => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) app.resize(panel, Math.max(1,width(e.clientX)))
    }}
    onKeyDown={e => {
      if (e.key === 'Enter' || e.key === 'Home') app.resize(panel, 0)
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        app.resize(panel, width(e.currentTarget.getBoundingClientRect().x + (e.key === 'ArrowLeft' ? -16 : 16)))
      }
    }}/>
}

function Tabs() {
  const key = 'application/x-space-tab'
  const {tab, page, draft} = app
  useEffect(() => {
    document.querySelector('.tab[aria-current]')?.scrollIntoView({block:'nearest',inline:'nearest'})
  }, [tab?.id, app.active])
  return <>
    <header className="toolbar">
      {!app.files && <Icon label="Show Files" icon={PanelLeftOpen} click={() => app.panel('files', true)}/>}
      <div className="tabstrip" role="tablist" aria-label="Documents"
        onDragOver={e => { if (e.dataTransfer.types.includes(key)) e.preventDefault() }}
        onDrop={e => {
          const id = e.dataTransfer.getData(key)
          const before = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]')?.dataset.tab
          if (id) app.run(() => app.reorder(id, before))
        }}>
        {app.tabs.map((item, index) => {
          const path = item.stack[item.index].path
          const name = pageTitle(item.stack[item.index])
          const selected = item === tab
          return <div className="tab" key={item.id} data-tab={item.id} aria-current={selected || undefined}
            draggable onDragStart={e => e.dataTransfer.setData(key, item.id)}>
            <button role="tab" title={path.startsWith(':') ? name : path} aria-selected={selected}
              onClick={() => app.run(() => app.activate(item.id))}
              onKeyDown={e => {
                if (e.key === 'Delete') app.run(() => app.close(item.id))
                if (e.altKey || !['ArrowLeft','ArrowRight'].includes(e.key)) return
                const next = app.tabs[(index + (e.key === 'ArrowLeft' ? -1 : 1) + app.tabs.length) % app.tabs.length]
                app.run(async () => {
                  await app.activate(next.id)
                  closePanelFocus()
                })
              }}>
              {path === ':history' ? <History/> : path === ':tasks' || path === ':temporary' || viewPath(path) ? <ListChecks/> : <FileText/>}<span className="ellipsis">{name}</span>
            </button>
            <Icon label={'Close ' + name} icon={X} click={() => app.run(() => app.close(item.id))}/>
          </div>
        })}
      </div>
      <div className="tools">
        <Icon label="Change history" icon={History} disabled={!app.link.connected}
          click={e => app.run(() => app.open(':history', e.ctrlKey || e.metaKey))}/>
        <button className="square" title="Search Space (Ctrl / Cmd + K)" aria-label="Search Space"
          aria-keyshortcuts="Control+k Meta+k" onClick={() => app.showSearch()}><Search/></button>
        {!app.chat && <button title="Chat" onClick={() => app.panel('chat', true)}><MessageSquare/>Chat</button>}
      </div>
    </header>
    {page && <nav className="nav">
      <div className="arrows">
        <Icon label="Back" icon={ArrowLeft} disabled={!tab.index} click={() => app.run(() => app.go(-1))}/>
        <Icon label="Forward" icon={ArrowRight} disabled={!tab.stack[tab.index+1]} click={() => app.run(() => app.go(1))}/>
      </div>
      <span className="ellipsis">{page.path.startsWith(':') ? pageTitle(page) : page.path}</span>
      {draft && <div className="tools">
        {page.edit && <>
          <span role="status">{draft.text !== draft.saved ? 'Unsaved' : 'Saved'}</span>
          <Icon label="Save" icon={Save} click={() => app.run(() => app.save())} disabled={!app.link.connected}/>
        </>}
        <Icon label={page.edit ? 'Read note' : 'Edit Markdown'} icon={page.edit ? BookOpen : Pencil}
          click={() => app.run(() => app.mode(!page.edit))}/>
      </div>}
    </nav>}
  </>
}

function closePanelFocus() {
  document.querySelector<HTMLElement>('main [aria-selected=true]')?.focus()
}

function Workspace() {
  useSyncExternalStore(app.subscribe, app.snapshot)
  const {draft, page, data, link, toast} = app
  const files = app.space ? data.tree : data.tree.filter(regular)
  const notes = files.filter(e => !e.dir && notePath(e.path))
  const workspace = link.session?.name
  const notice = toast && (data.history.find(c => c.id === (toast.inverse || toast.id)) ?? toast)

  useEffect(() => { document.title = (page ? pageTitle(page) : workspace || 'Files') + ' · Space' }, [page?.path, page?.id, workspace])
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => { app.toast = undefined; app.changed() }, 7000)
    return () => clearTimeout(id)
  }, [toast])

  return <div className="window">
    {app.files && <><Files app={app} entries={files}/><Divider panel="files"/></>}
    {(app.files || app.chat) && <div className="backdrop" onClick={() => closePanel(app, app.files ? 'files' : 'chat')}/>}
    <main>
      <Tabs/>
      {link.error && <div className="banner" role="alert">{link.error}</div>}
      {data.warning && <div className="banner" role="alert">{data.warning}</div>}
      {app.error && draft?.conflict === undefined && !app.creating && !app.dialog && <div className="banner" role="alert">{app.error}</div>}
      {draft?.conflict !== undefined && <div role="alert" className="banner">
        The file changed on disk.
        <button onClick={() => { app.dialog = 'conflict'; app.changed() }}>Compare</button>
      </div>}
      {page?.path === ':history' ? <HistoryView app={app} key={page.id}/> :
        page && (page.custom || page.viewError) ? <CustomPane app={app} key={page.id} page={page}/> :
        page && (page.path === ':tasks' || viewPath(page.path)) ? <Tasks app={app} key={page.id}/> :
        draft && page ? <Editor key={page.id} app={app} page={page} draft={draft}/> :
        <section className="welcome scroll">
          <h1>{workspace || 'Space'}</h1>
          <button onClick={() => start(app, 'note')} disabled={!link.connected}><Plus/>New note</button>
          <button disabled={!notes.length} onClick={() => { app.dialog = 'open'; app.changed() }}><FileText/>Open note</button>
        </section>}
      {notice && page?.path !== ':history' && <div role="status" className="toast">
        <span className="ellipsis">{notice.paths.join(', ')}</span>
        <Reversal row={notice}/>
        <Icon label="Dismiss" icon={X} click={() => {app.toast = undefined; app.changed()}}/>
      </div>}
    </main>
    {app.chat && <>
      <Divider panel="chat"/>
      <aside aria-label="Chat" className="panel chat" style={{flexBasis: app.chatWidth || undefined}}>
        <header className="toolbar"><strong>Chat</strong>
          <Icon label="Hide Chat" icon={PanelRightClose} click={() => closePanel(app, 'chat')}/>
        </header>
        <p>Codex is not connected.</p>
      </aside>
    </>}
    {app.dialog === 'open' && <Modal name="Open note">
      {notes.map(e => <button key={e.path} className="option" onClick={event => app.run(() =>
        app.open(e.path, event.ctrlKey || event.metaKey))}>
        <FileText/><span className="ellipsis">{e.path}</span>
      </button>)}
    </Modal>}
    {app.dialog === 'conflict' && draft && <Conflict/>}
    {app.confirmation && <Confirm/>}
    {app.choosingView && <ChooseCustom app={app}/>}
    {app.overlay && <SearchSpace app={app}/>}
  </div>
}

window.addEventListener('beforeunload', e => {
  if (app.dirty) { e.preventDefault(); e.returnValue = true }
})
window.addEventListener('keydown', e => {
  if (app.dialog || app.confirmation || app.choosingView || document.querySelector('dialog.view-form[open]')) return
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    if (!app.overlay) app.showSearch()
    return
  }
  if (app.overlay) return
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault()
    app.run(() => app.save())
  }
  if (e.altKey && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault()
    const delta = e.key === 'ArrowLeft' ? -1 : 1
    if (app.tab?.stack[app.tab.index + delta]) app.run(() => app.go(delta))
  }
  if (e.key === 'Escape' && !app.creating && narrow()) {
    if (app.files || app.chat) closePanel(app, app.files ? 'files' : 'chat')
  }
})

createRoot(document.getElementById('space')!).render(<Workspace/>)
void app.link.connect()
