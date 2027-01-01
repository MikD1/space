import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type MouseEvent } from 'react'
import {
  Check, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Ellipsis, File, FileText,
  FolderClosed, FolderPlus, PanelsTopLeft, PanelLeft, Plus, FileImage, FileStack, LayoutGrid, Pencil, PenLine,
  Trash2, X, History, FileSpreadsheet, type LucideIcon,
  Archive, Backpack, BadgeCheck, Book, Briefcase, Calendar, Camera, Car, Cat,
  ChartPie, Code, Coffee, Compass, CookingPot, Database, Dumbbell, Film, Flag,
  Flower, Gift, Globe, GraduationCap, Hammer, Heart, House, Image, Inbox, Laptop,
  Lightbulb, Mail, Map as MapIcon, Music, Notebook, Palette, Plane, Rocket, Star, TreePine, User, Wallet
} from 'lucide-react'
import { pdfPath } from '../shared/api.ts'
import { csvPath } from '../shared/csv.ts'
import { incoming } from '../shared/incoming.ts'
import type { Entry } from '../shared/model.ts'
import { indexedNote } from '../shared/search.ts'
import { SpaceWindow, notePath, viewPath, join, parent, title } from './window.ts'
import { ModelPicker } from './model-picker.tsx'
import './files.css'

const icons: Record<string, LucideIcon> = {
  Archive, Backpack, BadgeCheck, Book, Briefcase, Calendar, Camera, Car, Cat,
  ChartPie, Code, Coffee, Compass, CookingPot, Database, Dumbbell, Film, Flag,
  Flower, Gift, Globe, GraduationCap, Hammer, Heart, House, Image, Inbox, Laptop,
  Lightbulb, Mail, Map: MapIcon, Music, Notebook, Palette, Plane, Rocket, Star, TreePine, User, Wallet
}

function folderIcon(app: SpaceWindow, path: string) {
  if (path === 'Incoming') return Inbox
  const name = app.data.icons[path]
  return Object.hasOwn(icons, name) ? icons[name] : FolderClosed
}

const mutablePath = (path: string) => path !== '.space' && !incoming(path)

export function fileIcon(path: string) {
  if (notePath(path)) return FileText
  if (viewPath(path)) return PanelsTopLeft
  if (csvPath(path)) return FileSpreadsheet
  if (pdfPath(path)) return FileStack
  return /\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(path) ? FileImage : File
}

export function Icon({label, icon: Glyph, click, disabled, expanded, keepFocus}: {
  label: string, icon: LucideIcon, click: (e: MouseEvent<HTMLButtonElement>) => void, disabled?: boolean, expanded?: boolean
  keepFocus?: boolean
}) {
  return <button className="square" title={label} aria-label={label} aria-expanded={expanded}
    onMouseDown={keepFocus ? e => e.preventDefault() : undefined} onClick={click} disabled={disabled}>
    <Glyph aria-hidden/>
  </button>
}

export function start(app: SpaceWindow, kind: 'folder' | 'note' | 'rename', dir = '', entry?: Entry) {
  const blankTab = kind === 'note' && app.page?.kind === 'blank' ? app.tab : undefined
  app.creating = {kind, dir, entry, blankTab}
  app.error = ''
  if (dir) app.expanded.add(dir)
  app.panel('files', true)
}

export function closePanel(app: SpaceWindow, name: 'chat' | 'files') {
  app.panel(name, false)
  document.querySelector<HTMLElement>('main [aria-selected=true], main .welcome button')?.focus()
}

// A file action may have captured the revision just before this window's
// own autosave. Advance that exact revision only, never an external change.
function fileRevision(app:SpaceWindow,entry:Entry) {
  const draft = app.drafts.get(entry.path)
  return draft?.csv?.savedFrom === entry.rev ? draft.rev : entry.rev
}

function NameField({app}: {app: SpaceWindow}) {
  const {kind, dir, entry, blankTab} = app.creating!
  const note = kind === 'note' || entry && !entry.dir && notePath(entry.path)
  const view = entry && !entry.dir && viewPath(entry.path)
  const Glyph = entry ? entry.dir ? folderIcon(app, entry.path) : fileIcon(entry.path) : note ? FileText : FolderClosed
  const [name, setName] = useState(entry ? note || view ? title(entry.path) : entry.path.split('/').at(-1)! : '')
  const label = entry ? 'Apply name' : note ? 'Create note' : 'Create folder'
  const [count, setCount] = useState<number>()
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    input.current?.select()
    input.current?.scrollIntoView({block: 'nearest'})
    if (!entry?.dir) return
    void app.link.call<{references:string[]}>('references', {path: entry.path})
      .then(result => setCount(result.references.length))
      .catch(e => { app.error = e.message; app.changed() })
  }, [entry])
  function cancel() {
    app.creating = undefined
    app.error = ''
    app.changed()
    requestAnimationFrame(() => {
      const path = entry?.path || dir
      document.querySelector<HTMLElement>(path ? `.tree-item[title="${CSS.escape(path)}"]` :
        note ? '.files .toolbar [title="New note at root"]' : '.files .toolbar [title="New folder at root"]')?.focus()
    })
  }
  async function submit() {
    const stem = view ? name.trim().replace(/\.view\.md$/i, '') : note ? name.trim().replace(/\.md$/i, '') : name.trim()
    if (!stem || /^[.]|[\\/:*?"<>|]/.test(stem)) throw Error('Choose a valid name.')
    const path = join(dir, stem + (view ? '.view.md' : note ? '.md' : ''))
    if (app.data.tree.some(e => e.path !== entry?.path && e.path.toLowerCase() === path.toLowerCase()))
      throw Error('That name is already in use.')
    await app.save()
    if (entry) {
      if (path !== entry.path) await app.mutate('move', {path: entry.path, rev: fileRevision(app,entry), to: path})
    } else if (note) {
      // The user can switch tabs or close the start page while choosing a name.
      const reuse = blankTab && app.tabs.includes(blankTab) && blankTab.stack[blankTab.index].kind === 'blank'
      if (reuse && blankTab !== app.tab) await app.activate(blankTab.id)
      await app.mutate('create', {path, from:{text:''}})
      await app.open(path, !!blankTab && !reuse, undefined, true)
    } else await app.mutate('mkdir', {path})
    app.creating = undefined
  }
  return <form onSubmit={event => {
    event.preventDefault()
    app.run(submit)
  }} onKeyDown={event => {
    if (event.key === 'Escape') { event.stopPropagation(); cancel() }
  }}>
    <div className="file-name">
      <Glyph/>
      <input autoFocus ref={input} aria-label={entry ? 'Rename' : note ? 'Note name' : 'Folder name'}
        aria-invalid={Boolean(app.error)} aria-describedby="file-name-info"
        placeholder={entry ? 'Rename' : note ? 'Note name' : 'Folder name'} required autoComplete="off" spellCheck={false}
        value={name} onChange={event => {
          setName(event.target.value)
          if (app.error) { app.error = ''; app.changed() }
        }}/>
      <button type="submit" title={label + ' (Enter)'} aria-label={label} disabled={!name.trim()}><Check/></button>
      <button type="button" title="Cancel (Esc)" aria-label={entry ? 'Cancel' : 'Cancel new ' + kind} onClick={cancel}><X/></button>
    </div>
    <div id="file-name-info">
      {count !== undefined && <div role="status">{count} {count === 1 ? 'file needs' : 'files need'} link updates</div>}
      {app.error && <div role="alert">{app.error}</div>}
    </div>
  </form>
}

type Menu = {entry: Entry, anchor: HTMLElement}
function Actions({app, menu, entries, close, move}: {
  app: SpaceWindow, menu: Menu, entries: Entry[], close: () => void, move: (entry: Entry, to: string) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const {entry, anchor} = menu
  const {path, dir} = entry
  const note = !dir && notePath(path)
  const saved = !dir && viewPath(path)
  const selected = app.data.icons[path]
  const folder = parent(path)
  const mutable = mutablePath(path)
  const destinations = ['', ...entries.filter(e => e.dir).map(e => e.path)]
    .filter(p => !incoming(p) && p !== folder && p !== path && !p.startsWith(path + '/'))
  const [expanded, setExpanded] = useState(destinations.length <= 8)
  const [choosing, setChoosing] = useState(false)
  useLayoutEffect(() => {
    const node = ref.current!
    function position() {
      const row = anchor.closest('.tree-row')?.getBoundingClientRect()
      if (!row) return
      const beside = row.right + node.offsetWidth + 12 <= innerWidth
      const above = row.bottom + node.offsetHeight + 10 > innerHeight && row.top > node.offsetHeight + 10
      const x = beside ? row.right + 5 : row.right - node.offsetWidth - 3
      const y = beside ? row.top - 2 : above ? row.top - node.offsetHeight - 2 : row.bottom + 2
      node.style.left = Math.max(6, Math.min(x, innerWidth - node.offsetWidth - 7)) + 'px'
      node.style.top = Math.max(6, Math.min(y, innerHeight - node.offsetHeight - 7)) + 'px'
    }
    position()
    window.addEventListener('resize', position)
    return () => window.removeEventListener('resize', position)
  }, [menu, choosing, expanded])
  useLayoutEffect(() => {
    const node = ref.current!
    const active = node.querySelector<HTMLButtonElement>('.icons [aria-pressed=true]') ?? node.querySelector('button')
    active?.focus()
  }, [menu, choosing])
  useEffect(() => {
    function away(event: Event) {
      const target = event.target as Element
      if (!ref.current?.contains(target) && !target.closest('.tree-row .square[aria-expanded=true]')) close()
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  })
  function icon(name: string) {
    close()
    anchor.focus()
    app.run(async () => { await app.mutate('icon', {path, icon: name}) })
  }
  function rename() {
    close()
    start(app, 'rename', folder, entry)
  }
  return <div className="file-menu" ref={ref} role="group" aria-label={path + ' actions'} onKeyDown={event => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      if (choosing) setChoosing(false)
      else { close(); anchor.focus() }
      return
    }
    if (event.key === 'F2' && !choosing && mutable) {
      event.preventDefault()
      rename()
      return
    }
    const stride = choosing ? 5 : 1
    const step = event.key === 'ArrowDown' ? stride : event.key === 'ArrowUp' ? -stride :
      choosing && event.key === 'ArrowRight' ? 1 : choosing && event.key === 'ArrowLeft' ? -1 : 0
    if (step) {
      event.preventDefault()
      const items = [...event.currentTarget.querySelectorAll('button')]
      const index = items.indexOf(document.activeElement as HTMLButtonElement)
      const next = index + step
      if (choosing && index === items.length - 1 && step > 0) items[0].focus()
      else if (choosing && (next < 0 || next >= items.length)) items.at(-1)?.focus()
      else items[(next + items.length) % items.length]?.focus()
    }
  }}>
    {choosing ? <>
      <div className="icon-title ellipsis" title={path}>Icon for “{path.split('/').at(-1)}”</div>
      <div className="icons" role="group" aria-label={'Icon for ' + path}>{Object.entries(icons).map(([name, Glyph]) =>
        <button key={name} title={name} aria-label={name} aria-pressed={name === selected} onClick={() => icon(name)}>
          <Glyph/>
        </button>)}</div>
      <div className="icon-default">
        <button aria-pressed={!selected} onClick={() => icon('')}><FolderClosed/>Use default{!selected && <Check/>}</button>
      </div>
    </> : <>
      {saved && <button onClick={() => { close(); app.run(() => app.open(path)) }}><PanelsTopLeft/>Open</button>}
      {!dir && <button onClick={() => { close(); app.run(() => app.open(path, true)) }}><Plus/>Open in new tab</button>}
      {note && indexedNote(path) && <button onClick={() => {
        close()
        app.run(() => app.openHistory(path))
      }}><History/>Note history</button>}
      {dir && <button onClick={() => { close(); start(app, 'folder', path) }}><FolderPlus/>New folder</button>}
      {mutable && <>
        <button onClick={rename}><Pencil/>Rename<kbd aria-hidden>F2</kbd></button>
        {dir && <button onClick={() => setChoosing(true)}><LayoutGrid/>Change icon</button>}
        {destinations.length > 0 && <>
          <button className="move-to" aria-expanded={expanded} aria-controls="move-destinations"
            onClick={() => setExpanded(!expanded)}>Move to{expanded ? <ChevronDown/> : <ChevronRight/>}</button>
          <div id="move-destinations" role="group" aria-label="Move to">
            {expanded && destinations.map(p => {
              const Destination = folderIcon(app, p)
              return <button key={p} title={p || 'Workspace root'} onClick={() => {close(); move(entry, p)}}>
                <Destination/>{p || 'Workspace root'}
              </button>
            })}
          </div>
        </>}
        <button className="danger" onClick={() => {
          close()
          app.run(async () => { await app.save(); await app.mutate('delete', {path, rev: fileRevision(app,entry)}) })
        }}><Trash2/>Delete {dir ? 'folder' : note ? 'note' : saved ? 'view' : csvPath(path) ? 'CSV file' : 'attachment'}</button>
      </>}
    </>}
  </div>
}

const dragKey = 'application/x-space-path'
export function Files({entries, app}: {entries: Entry[], app: SpaceWindow}) {
  const [menu, setMenu] = useState<Menu>()
  const [target, setTarget] = useState<string>()
  const drag = useRef<{entry: Entry, opened: Set<string>, timer?: ReturnType<typeof setTimeout>} | null>(null)
  const treeRef = useRef<HTMLDivElement>(null)
  const folders = new Map<string, Entry[]>()
  // A newly created note can open before its row arrives in the next snapshot.
  const activeFile = app.page?.kind === 'file' ? app.page.path : undefined
  let listed = false
  for (const item of entries) {
    if (item.path === activeFile) listed = true
    const dir = parent(item.path)
    if (!folders.has(dir)) folders.set(dir, [])
    folders.get(dir)!.push(item)
  }
  for (const group of folders.values()) {
    group.sort((a, b) => Number(b.dir) - Number(a.dir) || a.path.localeCompare(b.path, 'en'))
  }
  const reveal = app.folder || listed ? app.treeReveal : undefined
  useLayoutEffect(() => {
    if (reveal === undefined) return
    const container = treeRef.current!
    const row = container.querySelector('.tree-item[aria-current]')?.getBoundingClientRect()
    if (!row) return
    const bounds = container.getBoundingClientRect()
    if (row.top < bounds.top) container.scrollTop += row.top - bounds.top
    else if (row.bottom > bounds.bottom) container.scrollTop += row.bottom - bounds.bottom
  }, [reveal, app.folder])

  function show(entry: Entry, anchor: HTMLElement) {
    setMenu({entry, anchor})
  }
  function move(entry: Entry, to: string) {
    if (parent(entry.path) === to) return
    app.run(async () => {
      await app.save()
      await app.mutate('move', {path: entry.path, rev: fileRevision(app,entry), to: join(to, entry.path.split('/').at(-1)!)})
      if (to) app.expanded.add(to)
    })
  }
  function finish(cancel: boolean) {
    if (!drag.current) return
    clearTimeout(drag.current.timer)
    if (cancel) drag.current.opened.forEach(path => app.expanded.delete(path))
    drag.current = null
    setTarget(undefined)
    app.changed()
  }
  function over(event: DragEvent, dir: string) {
    const state = drag.current
    if (!state) return
    event.stopPropagation()
    if (incoming(dir) || dir === state.entry.path || dir.startsWith(state.entry.path + '/')) {
      clearTimeout(state.timer)
      setTarget(undefined)
      return
    }
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    if (target === dir) return
    clearTimeout(state.timer)
    setTarget(dir)
    if (dir && !app.expanded.has(dir)) state.timer = setTimeout(() => {
      state.opened.add(dir)
      app.expanded.add(dir)
      app.changed()
    }, 500)
  }
  function drop(event: DragEvent) {
    if (target === undefined || !drag.current) return
    event.preventDefault()
    move(drag.current.entry, target)
    finish(false)
  }
  function tree(folder: string): React.ReactNode {
    const creating = app.creating
    return <>
      {creating && !creating.entry && creating.dir === folder && <NameField key={creating.kind} app={app}/>}
      {folders.get(folder)?.map(entry => {
        const {path, dir} = entry
        const open = app.expanded.has(path)
        const note = !dir && notePath(path)
        const saved = !dir && viewPath(path)
        const mutable = mutablePath(path)
        const actions = !dir || !incoming(path)
        const temporaryRoot = dir && path === 'Incoming'
        const Glyph = dir ? folderIcon(app, path) : fileIcon(path)
        return <div key={path}>
          {creating?.entry?.path === path ? <NameField app={app}/> :
            <div className={'tree-row' + (target === path ? ' drop' : '')}
              draggable={mutable} onDragStart={e => {
                e.dataTransfer.setData(dragKey, path)
                e.dataTransfer.effectAllowed = 'copyMove'
                drag.current = {entry, opened: new Set()}
              }}
              onDragOver={e => over(e, dir ? path : folder)}
              onDragEnd={() => finish(true)}
              onContextMenu={e => {
                if (!actions) return
                e.preventDefault()
                show(entry, e.currentTarget.querySelector('button')!)
              }}
              onKeyDown={e => {
                if (!actions || e.key === 'Shift' || e.target === e.currentTarget) return
                if (e.key === 'F2' && mutable) { e.preventDefault(); start(app, 'rename', folder, entry) }
                if (e.shiftKey && e.key === 'F10') { e.preventDefault(); show(entry, e.target as HTMLElement) }
              }}>
              <button className="tree-item" title={path}
                aria-keyshortcuts={mutable ? 'F2 Shift+F10' : actions ? 'Shift+F10' : undefined}
                aria-label={temporaryRoot ? path : undefined}
                aria-description={temporaryRoot ? 'Temporary copies. Keep your originals elsewhere.' : undefined}
                onClick={e => {
                  if (dir) {
                    app.folder = path
                    if (open) app.expanded.delete(path)
                    else app.expanded.add(path)
                    app.changed()
                  } else app.run(() => app.open(path, e.ctrlKey || e.metaKey))
                }}
                aria-current={app.folder ? app.folder === path || undefined : activeFile === path ? 'page' : undefined}
                aria-expanded={dir ? open : undefined}>
                {dir && (open ? <ChevronDown/> : <ChevronRight/>)}
                <Glyph/>
                <span className="ellipsis">{note || saved ? title(path) : path.split('/').at(-1)}</span>
                {temporaryRoot && <span className="temporary" title="Keep your originals elsewhere.">Temporary</span>}
              </button>
              {dir && actions && <Icon label={'New note in ' + path} icon={Plus} click={() => start(app, 'note', path)}/>}
              {actions && <Icon label={'Actions for ' + path} icon={Ellipsis} expanded={menu?.entry.path === path}
                click={e => menu?.entry.path === path ? setMenu(undefined) : show(entry, e.currentTarget)}/>}
            </div>}
          {dir && open && <div className="children" onDragOver={e => over(e, path)}>{tree(path)}</div>}
        </div>
      })}
    </>
  }

  // Expanded descendants under a closed root are invisible.
  const roots = folders.get('')?.filter(entry => entry.dir) ?? []
  const collapse = roots.some(entry => app.expanded.has(entry.path))
  const empty = entries.every(entry => entry.dir && entry.path === 'Incoming')
  return <aside aria-label="Files" className="panel files" style={{flexBasis: app.filesWidth || undefined}}>
    <header className="toolbar">
      <strong><FolderClosed/>Files</strong>
      <div className="folder-tools" role="group" aria-label="File actions">
        <Icon label="New note at root" icon={PenLine} click={() => start(app, 'note')}/>
        <Icon label="New folder at root" icon={FolderPlus} click={() => start(app, 'folder')}/>
        <Icon label={collapse ? 'Collapse all folders' : 'Expand all folders'} icon={collapse ? ChevronsDownUp : ChevronsUpDown}
          keepFocus disabled={!roots.length || empty && !collapse || !!app.creating} click={() => app.setFolders(!collapse)}/>
      </div>
      <span className="toolbar-separator"/>
      <Icon label="Hide Files" icon={PanelLeft} click={() => closePanel(app, 'files')}/>
    </header>
    <div ref={treeRef} className={'tree scroll' + (target === '' ? ' drop' : '')} onDragOver={e => over(e, '')} onDrop={drop}>
      {tree('')}
      {!app.creating && empty && !collapse && app.link.connected && <div className="empty">No files yet</div>}
    </div>
    <footer><FolderClosed/><strong className="ellipsis">{app.link.session?.name}</strong>
      <ModelPicker app={app}/>
    </footer>
    {menu && <Actions key={menu.entry.path} app={app} menu={menu} entries={entries} close={() => setMenu(undefined)} move={move}/>}
  </aside>
}
