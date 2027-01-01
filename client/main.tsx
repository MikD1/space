import './fonts.ts'
import './style.css'
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowLeft, ArrowRight, BookOpen, File, FileText, FolderClosed, Search, History, MessageSquareText, PanelLeft,
  Pencil, Plus, Redo2, Undo2, X
} from 'lucide-react'
import type { Row } from '../shared/model.ts'
import { SpaceWindow, chatOverlay, filesOverlay, notePath, regular, pageTitle, parent, viewPath } from './window.ts'
import { markdownPath } from '../shared/tabs.ts'
import { incoming } from '../shared/incoming.ts'
import { Files, Icon, start, closePanel, fileIcon } from './files.tsx'
import { FilePreview } from './file-preview.tsx'
import { CsvEditor } from './csv.tsx'
import { HistoryView } from './history.tsx'
import { SearchSpace } from './search.tsx'
import { CustomPane } from './custom.tsx'
import { ViewSaveAction } from './view-form.tsx'
import { viewIcon } from './view-icons.ts'
import { Editor } from './editor.tsx'
import { attention } from './agent.ts'
import { ChatPanel, Indicator } from './chat.tsx'
import { Notifications } from './assignment.tsx'

const app = new SpaceWindow()

function Modal({name, children, confirm}: {name: string, children: ReactNode, confirm?: boolean}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  return <dialog ref={ref} aria-label={name} className={confirm ? 'confirm-delete' : undefined} onClose={() => {
    app.confirmation?.answer(false)
    app.dialog = undefined
    app.changed()
  }}>
    {!confirm && <header>
      <h2>{name}</h2>
      <Icon label="Close" icon={X} click={() => ref.current!.close()}/>
    </header>}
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
  return <Modal name="Confirm deletion" confirm>
    <strong>Delete {root.path}?</strong>
    {(root.dir || targets.length > 1) && <details>
      <summary>Contents · {folders} folders · {notes} notes · {others} other files</summary>
      <ul>{targets.map(t => <li key={t.path}>
        {t.dir ? <FolderClosed/> : notePath(t.path) ? <FileText/> : <File/>}{t.path}
      </li>)}</ul>
    </details>}
    {references.length ? <>
      <p>Links from these files will stop working</p>
      <ul>{references.map(path => {
        const Glyph = fileIcon(path)
        return <li key={path}><Glyph/>{path}</li>
      })}</ul>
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
  const unavailable = draft.csv && app.data.tree.some(file => file.path === draft.path)
  return <Modal name="Compare">
    <h3>On disk</h3><pre>{disk?.text ?? (unavailable ? 'No editable CSV text available.' : 'Missing file')}</pre>
    <h3>Unsaved draft</h3><pre>{draft.text}</pre>
    <button onClick={() => {
      if (disk) {
        Object.assign(draft, disk, {saved: disk.text, conflict: undefined})
        if (draft.csv) draft.csv = {undo:[],redo:[]}
      } else draft.text = draft.saved
      draft.failure = draft.pending = draft.version = undefined
      app.error = ''
      app.dialog = undefined
      app.changed()
      void app.link.refresh()
    }}>Discard draft</button>
    {disk && <button onClick={() => {
      draft.rev = disk.rev
      draft.saved = disk.text
      draft.conflict = undefined
      draft.failure = draft.pending = draft.version = undefined
      app.dialog = undefined
      app.run(() => app.save())
    }}>Save draft over disk</button>}
  </Modal>
}

function Reversal({row}: {row: Row}) {
  return row.state === 'Kept' ? <span>Kept</span> :
    <button className="action" disabled={app.busy || !app.link.connected}
      // Reversal already flushes the editor. Blur would disable this button before click.
      onMouseDown={event => event.preventDefault()} onClick={() => app.reverse(row)}>
      {row.state === 'Undone' ? 'Redo' : 'Undo'}
    </button>
}

function Divider({panel}: {panel: 'files' | 'chat'}) {
  const label = panel === 'files' ? 'Resize Files' : 'Resize Chat'
  const width = (x: number) => panel === 'files' ? x : innerWidth - x
  return <div role="separator" aria-label={label} title={label} aria-orientation="vertical" tabIndex={0}
    className={'divider resize-' + panel} inert={!!app.floatingPanel}
    onDoubleClick={() => app.resize(panel, 0)}
    onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
    onPointerMove={e => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) app.resize(panel, Math.max(1,width(e.clientX)), true)
    }}
    onLostPointerCapture={() => app.finishResize(panel)}
    onKeyDown={e => {
      if (e.key === 'Enter' || e.key === 'Home') app.resize(panel, 0)
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        app.resize(panel, width(e.currentTarget.getBoundingClientRect().x + (e.key === 'ArrowLeft' ? -16 : 16)))
      }
    }}/>
}

function Tabs() {
  const key = 'application/x-space-tab'
  const {tab, document: page, draft} = app
  const folder = page && parent(page.path)
  useEffect(() => {
    const active = document.querySelector('.tab[aria-current]')
    if (!active) return
    const observer = new ResizeObserver(() => active.scrollIntoView({block:'nearest',inline:'nearest'}))
    observer.observe(active)
    observer.observe(active.parentElement!)
    return () => observer.disconnect()
  }, [tab?.id, app.active, page?.path])
  return <>
    <header className="toolbar">
      {!app.files && <Icon label="Show Files" icon={PanelLeft} click={() => app.panel('files', true)}/>}
      <div className="tabstrip" role="tablist" aria-label="Documents"
        onDragOver={e => { if (e.dataTransfer.types.includes(key)) e.preventDefault() }}
        onDrop={e => {
          const id = e.dataTransfer.getData(key)
          const before = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]')?.dataset.tab
          if (id) app.run(() => app.reorder(id, before))
        }}>
        {app.tabs.map((item, index) => {
          const currentPage = item.stack[item.index]
          const {kind,path} = currentPage
          const name = pageTitle(currentPage)
          const Glyph = kind === 'blank' ? File : kind === 'history' ? History :
            kind === 'view' || viewPath(path) ? viewIcon(currentPage.custom?.icon) : fileIcon(path)
          const selected = item === tab
          return <div className="tab" key={item.id} data-tab={item.id} aria-current={selected || undefined}
            draggable onDragStart={e => e.dataTransfer.setData(key, item.id)}>
            <button role="tab" title={kind === 'file' ? path : name} aria-selected={selected}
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
              <Glyph/><span className="ellipsis">{name}</span>
            </button>
            <Icon label={'Close ' + name} icon={X} click={() => app.run(() => app.close(item.id))}/>
          </div>
        })}
      </div>
      <Icon label="New tab" icon={Plus} disabled={!app.link.connected} click={({currentTarget}) => app.run(async () => {
        await app.newTab()
        if (document.activeElement === currentTarget) closePanelFocus()
      })}/>
      <div className="tools">
        <button className="square" title="Search Space (Ctrl / Cmd + K)" aria-label="Search Space"
          aria-keyshortcuts="Control+k Meta+k" onClick={() => app.showSearch()}><Search/>
          <Indicator job={attention(app.agent.overlays)}/>
        </button>
        {!app.chat && <button title="Chat" aria-label="Chat" onClick={() => app.agent.toggle()}>
          <MessageSquareText/><span>Chat</span><Indicator job={attention(app.agent.chats)}/>
        </button>}
      </div>
    </header>
    {page && <nav className="nav">
      <div className="arrows">
        <Icon label="Back" icon={ArrowLeft} disabled={!tab.index} click={() => app.run(() => app.go(-1))}/>
        <Icon label="Forward" icon={ArrowRight} disabled={!tab.stack[tab.index+1]} click={() => app.run(() => app.go(1))}/>
      </div>
      <span className="path" title={page.kind === 'file' ? page.path : pageTitle(page)}>
        {folder && <><span className="ellipsis">{folder}</span><span className="separator">/</span></>}
        <span className="ellipsis current">{pageTitle(page)}
          {markdownPath(page.path) && <span className="extension">{page.path.match(/(?:\.view)?\.md$/i)?.[0]}</span>}
        </span>
      </span>
      {incoming(page.path) && <span className="temporary">{page.path === 'Incoming' ? 'Read-only' : 'Temporary · Read-only'}</span>}
      {page.custom && !page.viewError && <ViewSaveAction app={app} page={page} key={page.id}/>}
      {draft && <div className="tools">
        {draft.csv && <>
          <Icon label="Undo CSV edit" icon={Undo2} disabled={!draft.csv.undo.length} click={() => app.undoCsv()}/>
          <Icon label="Redo CSV edit" icon={Redo2} disabled={!draft.csv.redo.length} click={() => app.undoCsv(true)}/>
        </>}
        <Icon label={draft.csv ? (page.edit ? 'Show table' : 'Edit CSV text') : (page.edit ? 'Read note' : 'Edit Markdown')}
          icon={page.edit ? BookOpen : Pencil}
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
  const failure = draft?.conflict === undefined && !link.error && draft?.failure
  const files = app.space ? data.tree : data.tree.filter(regular)
  const notes = files.filter(e => !e.dir && notePath(e.path))
  const workspace = link.session?.name
  const notice = toast && (data.history.find(c => c.id === (toast.inverse || toast.id)) ?? toast)
  const overlay = app.floatingPanel
  const previousPanel = useRef(overlay)

  useLayoutEffect(() => {
    const previous = previousPanel.current
    previousPanel.current = overlay
    if (overlay) {
      const panel = document.querySelector<HTMLElement>('.panel.' + overlay)!
      if (!panel.contains(document.activeElement)) panel.querySelector<HTMLElement>('.toolbar button')?.focus()
    } else if (previous && document.activeElement === document.body) {
      document.querySelector<HTMLElement>('main [aria-selected=true], main .welcome button')?.focus()
    }
  }, [overlay])
  useEffect(() => { document.title = (page ? pageTitle(page) : workspace || 'Files') + ' · Space' }, [page?.path, page?.id, page?.custom?.name, workspace])
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => { app.toast = undefined; app.changed() }, 7000)
    return () => clearTimeout(id)
  }, [toast])

  if (!link.session) return link.error ? <div role="alert">{link.error}</div> : null
  return <div className="window" data-priority={app.files && app.chat ? app.panelPriority : null}>
    {app.files && <><Files app={app} entries={files}/><Divider panel="files"/></>}
    {overlay && <div className="backdrop" onClick={() => closePanel(app, overlay)}/>}
    <main inert={!!overlay}>
      <Tabs/>
      {link.error && <div className="banner" role="alert">{link.error}</div>}
      {data.warning && !(failure && data.warning.includes(failure.message)) &&
        <div className="banner" role="alert">{data.warning}</div>}
      {failure && <div className="banner" role="alert">
        {failure.history ? 'Could not add the saved file to history.' : 'Could not save. Keep this window open.'}
        {' '}{failure.message}
        <button disabled={app.busy || !link.connected} onClick={() => app.run(() => app.retrySave())}>Retry</button>
      </div>}
      {app.error && draft?.conflict === undefined && !app.creating && !app.dialog && <div className="banner" role="alert">{app.error}</div>}
      {draft?.conflict !== undefined && <div role="alert" className="banner">
        The file changed on disk.
        <button onClick={() => { app.dialog = 'conflict'; app.changed() }}>Compare</button>
      </div>}
      {!app.restored ? <section className="welcome" role="status">Opening workspace…</section> :
        page?.kind === 'history' ? <HistoryView app={app} key={page.id}/> :
        draft?.csv && page ? <CsvEditor app={app} page={page} draft={draft} key={page.id}/> :
        page?.kind === 'file' && !markdownPath(page.path) ? <FilePreview app={app} page={page} key={page.id}/> :
        page && (page.custom || page.viewError) ? <CustomPane app={app} key={page.id} page={page}/> :
        draft && page ? <Editor key={page.id} app={app} page={page} draft={draft}/> :
        <section className="welcome scroll">
          <h1>{workspace || 'Space'}</h1>
          <button onClick={() => start(app, 'note')} disabled={!link.connected}><Plus/>New note</button>
          <button disabled={!notes.length} onClick={() => { app.dialog = 'open'; app.changed() }}><FileText/>Open note</button>
        </section>}
      {notice && page?.kind !== 'history' && <div role="status" className="toast">
        <span className="ellipsis" title={notice.paths.join(', ')}>{toast?.description ?? notice.paths.join(', ')}</span>
        <Reversal row={notice}/>
        <Icon label="Dismiss" icon={X} click={() => {app.toast = undefined; app.changed()}}/>
      </div>}
      <Notifications app={app}/>
    </main>
    {app.chat && <><Divider panel="chat"/><ChatPanel app={app} covered={overlay === 'files'}/></>}
    {app.dialog === 'open' && <Modal name="Open note">
      {notes.map(e => <button key={e.path} className="option" onClick={() => app.run(() => app.open(e.path))}>
        <FileText/><span>{e.path}</span>
      </button>)}
    </Modal>}
    {app.dialog === 'conflict' && draft && <Conflict/>}
    {app.confirmation && <Confirm/>}
    {app.overlay && <SearchSpace app={app}/>}
  </div>
}

filesOverlay.addEventListener('change', () => {
  if (filesOverlay.matches && !app.creating) app.files = false
  app.changed()
})
chatOverlay.addEventListener('change', () => {
  if (chatOverlay.matches && app.files) app.chat = false
  app.changed()
})

window.addEventListener('beforeunload', e => {
  if (app.dirty) { e.preventDefault(); e.returnValue = true }
})
window.addEventListener('keydown', e => {
  if (app.dialog || app.confirmation || document.querySelector('dialog[open]')) return
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    if (!app.overlay) app.showSearch()
    return
  }
  if (app.overlay) return
  if (app.draft?.csv && (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z'
    && e.target instanceof Element && (e.target === document.body || e.target.closest('main'))
    && !e.isComposing && !e.defaultPrevented) {
    e.preventDefault()
    app.undoCsv(e.shiftKey)
    return
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault()
    app.run(() => app.save())
  }
  const panel = app.floatingPanel
  if (!panel && e.altKey && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault()
    const delta = e.key === 'ArrowLeft' ? -1 : 1
    if (app.tab?.stack[app.tab.index + delta]) app.run(() => app.go(delta))
  }
  if (e.key === 'Escape' && !app.creating && panel) closePanel(app, panel)
})

createRoot(document.getElementById('space')!).render(<Workspace/>)
void app.link.connect()
