import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ChevronDown, ChevronRight, File, FilePlus2, FileText, Folder, FolderPlus,
  History, MessageSquare, PanelLeftClose, PanelLeftOpen, PanelRightClose,
  Plus, Save, X, type LucideIcon
} from 'lucide-react'
import type { Entry, Row } from '../shared/model.ts'
import { SpaceWindow, narrow, notePath, regular, title } from './window.ts'
import './style.css'

const app = new SpaceWindow()

function Icon({label, icon: Glyph, click, disabled}: {
  label: string, icon: LucideIcon, click: () => void, disabled?: boolean
}) {
  return <button className="square" title={label} aria-label={label} onClick={click} disabled={disabled}>
    <Glyph aria-hidden/>
  </button>
}

function start(kind: 'folder' | 'note') {
  app.creating = kind
  app.error = ''
  app.panel('files', true)
}

function Tree({files, parent = ''}: {files: Map<string, Entry[]>, parent?: string}) {
  const [expanded, setExpanded] = useState(new Set<string>())
  return files.get(parent)?.map(({path, dir}) => {
    const open = expanded.has(path)
    const note = !dir && notePath(path)
    const click = () => {
      if (!dir) app.run(() => app.open(path))
      else {
        const next = new Set(expanded)
        if (open) next.delete(path)
        else next.add(path)
        setExpanded(next)
      }
    }
    return <div key={path}>
      <button onClick={click} title={path} disabled={!dir && !note}
        aria-current={app.draft?.path === path ? 'page' : undefined}
        aria-expanded={dir ? open : undefined}>
        {dir ? <>{open ? <ChevronDown/> : <ChevronRight/>}<Folder/></> : note ? <FileText/> : <File/>}
        <span className="ellipsis">{note ? title(path) : path.split('/').at(-1)}</span>
      </button>
      {open && <div style={{paddingLeft: 15}}><Tree files={files} parent={path}/></div>}
    </div>
  })
}

function closePanel(name: 'chat' | 'files') {
  app.panel(name, false)
  document.querySelector<HTMLElement>('main textarea, main .welcome button')?.focus()
}

function Files({entries}: {entries: Entry[]}) {
  const folders = new Map<string, Entry[]>()
  for (const item of entries) {
    const parent = item.path.split('/').slice(0, -1).join('/')
    if (!folders.has(parent)) folders.set(parent, [])
    folders.get(parent)!.push(item)
  }
  for (const group of folders.values()) {
    group.sort((a, b) => Number(b.dir) - Number(a.dir) || a.path.localeCompare(b.path, 'en'))
  }
  return <aside aria-label="Files" className="panel files">
    <header className="toolbar">
      <strong>Files</strong>
      <Icon label="New note at root" icon={FilePlus2} click={() => start('note')}/>
      <Icon label="New folder" icon={FolderPlus} click={() => start('folder')}/>
      <Icon label="Hide Files" icon={PanelLeftClose} click={() => closePanel('files')}/>
    </header>
    <div className="tree scroll">
      {app.creating && <form key={app.creating} onSubmit={event => {
        event.preventDefault()
        const name = new FormData(event.currentTarget).get('name') as string
        app.run(() => app.create(name))
      }}>
        <input autoFocus aria-label={app.creating === 'note' ? 'Note name' : 'Folder name'} name="name"
          placeholder={'New ' + app.creating} required autoComplete="off"
          onKeyDown={e => {
            if (e.key === 'Escape') { app.creating = undefined; app.error = ''; app.changed() }
          }}/>
        {app.error && <div role="alert">{app.error}</div>}
      </form>}
      {!app.creating && !entries.length && app.link.connected && <div className="empty">No files yet</div>}
      <Tree files={folders}/>
    </div>
    <footer><Folder/><strong className="ellipsis">{app.link.session?.name}</strong></footer>
  </aside>
}

function Modal({name, children}: {name: string, children: ReactNode}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  return <dialog ref={ref} aria-label={name} onClose={() => {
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

function Reversal({row}: {row: Row}) {
  return row.state === 'Kept' ? <span>Kept</span> :
    <button className="action" disabled={app.busy || !app.link.connected} onClick={() => app.reverse(row)}>
      {row.state === 'Undone' ? 'Redo' : 'Undo'}
    </button>
}

function Workspace() {
  useSyncExternalStore(app.subscribe, app.snapshot)
  const {draft, data, link, toast} = app
  const files = data.tree.filter(regular)
  const notes = files.filter(e => !e.dir && notePath(e.path))
  const workspace = link.session?.name
  const notice = toast && (data.history.find(c => c.id === (toast.inverse || toast.id)) ?? toast)

  useEffect(() => { document.title = (draft ? title(draft.path) : workspace || 'Files') + ' · Space' }, [draft?.path, workspace])
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => { app.toast = undefined; app.changed() }, 7000)
    return () => clearTimeout(id)
  }, [toast])

  return <div className="window">
    {app.files && <Files entries={files}/>}
    {(app.files || app.chat) && <div className="backdrop" onClick={() => closePanel(app.files ? 'files' : 'chat')}/>}
    <main>
      <header className="toolbar">
        {!app.files && <Icon label="Show Files" icon={PanelLeftOpen} click={() => app.panel('files', true)}/>}
        <div className="tabstrip">
          {draft && <div className="tab">
            <FileText/><span className="ellipsis">{title(draft.path)}</span>
            <Icon label="Close tab" icon={X} click={() => app.run(() => app.open())}/>
          </div>}
        </div>
        <div className="tools">
          <Icon label="Change history" icon={History} click={() => { app.dialog = 'history'; app.changed() }}/>
          {!app.chat && <button title="Chat" onClick={() => app.panel('chat', true)}><MessageSquare/>Chat</button>}
        </div>
      </header>
      {link.error && <div className="banner" role="alert">{link.error}</div>}
      {data.warning && <div className="banner" role="alert">{data.warning}</div>}
      {app.error && !app.creating && !app.dialog && <div className="banner" role="alert">{app.error}</div>}
      {draft ? <>
        <nav className="nav">
          <span className="ellipsis">{draft.path}</span>
          <div className="tools">
            <span role="status">{app.dirty ? 'Unsaved' : 'Saved'}</span>
            <Icon label="Save" icon={Save} click={() => app.save()} disabled={!app.dirty || app.busy || !link.connected}/>
          </div>
        </nav>
        {draft.conflict !== undefined && <div role="alert" className="banner">
          The file changed on disk.
          <button onClick={() => { app.dialog = 'conflict'; app.changed() }}>Compare</button>
        </div>}
        <textarea className="note scroll" aria-label="Markdown" autoFocus key={draft.path}
          placeholder="Write a note…" value={draft.text}
          onChange={event => {
            draft.text = draft.text.includes('\r\n') ? event.target.value.replaceAll('\n', '\r\n') : event.target.value
            app.changed()
          }}/>
      </> : <section className="welcome scroll">
        <h1>{workspace || 'Space'}</h1>
        <button onClick={() => start('note')} disabled={!link.connected}><Plus/>New note</button>
        <button disabled={!notes.length} onClick={() => { app.dialog = 'open'; app.changed() }}><FileText/>Open note</button>
      </section>}
      {notice && <div role="status" className="toast">
        <span className="ellipsis">{notice.paths.join(', ')}</span>
        <Reversal row={notice}/>
        <Icon label="Dismiss" icon={X} click={() => {app.toast = undefined; app.changed()}}/>
      </div>}
    </main>
    {app.chat && <aside aria-label="Chat" className="panel chat">
      <header className="toolbar"><strong>Chat</strong>
        <Icon label="Hide Chat" icon={PanelRightClose} click={() => closePanel('chat')}/>
      </header>
      <p>Codex is not connected.</p>
    </aside>}
    {app.dialog === 'open' && <Modal name="Open note">
      {notes.map(e => <button key={e.path} className="option" onClick={() => app.run(() => app.open(e.path))}>
        <FileText/><span className="ellipsis">{e.path}</span>
      </button>)}
    </Modal>}
    {app.dialog === 'history' && <Modal name="Change history">
      {!data.history.length && <p>No changes yet</p>}
      {data.history.map(row => <div key={row.id} className="entry">
        <div>{row.paths.join(', ')}<small>{row.action} · {row.origin} · {new Date(row.time).toLocaleString('en')}</small></div>
        <Reversal row={row}/>
      </div>)}
    </Modal>}
    {app.dialog === 'conflict' && draft && <Modal name="Compare">
      <h3>On disk</h3><pre>{draft.conflict?.text ?? 'Missing file'}</pre>
      <h3>Unsaved draft</h3><pre>{draft.text}</pre>
      <button onClick={() => {
        const disk = draft.conflict
        app.draft = disk ? {...disk, saved: disk.text} : undefined
        app.dialog = undefined
        app.changed()
      }}>Discard draft</button>
      {draft.conflict && <button onClick={() => {
        draft.rev = draft.conflict!.rev
        draft.saved = draft.conflict!.text
        draft.conflict = undefined
        app.dialog = undefined
        app.save()
      }}>Save draft over disk</button>}
    </Modal>}
  </div>
}

window.addEventListener('beforeunload', e => {
  if (app.dirty) { e.preventDefault(); e.returnValue = true }
})
window.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault()
    app.save()
  }
  if (e.key === 'Escape' && !app.dialog && !app.creating && narrow()) {
    if (app.files || app.chat) closePanel(app.files ? 'files' : 'chat')
  }
})

createRoot(document.getElementById('space')!).render(<Workspace/>)
void app.link.connect()
