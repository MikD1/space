import { useEffect, useRef, useState, type DragEvent, type MouseEvent } from 'react'
import {
  ChevronDown, ChevronRight, Ellipsis, File, FilePlus2, FileText, Folder, FolderPlus, PanelsTopLeft,
  PanelLeftClose, Plus, FileImage, Eye, EyeOff, type LucideIcon,
  Archive, Backpack, BadgeCheck, Book, Briefcase, Calendar, Camera, Car, Cat,
  ChartPie, Code, Coffee, Compass, CookingPot, Database, Dumbbell, Film, Flag,
  Flower, Gift, Globe, GraduationCap, Hammer, Heart, House, Image, Inbox, Laptop,
  Lightbulb, Mail, Map as MapIcon, Music, Notebook, Palette, Plane, Rocket, Star, TreePine, User, Wallet
} from 'lucide-react'
import type { Entry } from '../shared/model.ts'
import { SpaceWindow, notePath, viewPath, join, parent, title } from './window.ts'

const icons: Record<string, LucideIcon> = {
  Archive, Backpack, BadgeCheck, Book, Briefcase, Calendar, Camera, Car, Cat,
  ChartPie, Code, Coffee, Compass, CookingPot, Database, Dumbbell, Film, Flag,
  Flower, Gift, Globe, GraduationCap, Hammer, Heart, House, Image, Inbox, Laptop,
  Lightbulb, Mail, Map: MapIcon, Music, Notebook, Palette, Plane, Rocket, Star, TreePine, User, Wallet
}

export function Icon({label, icon: Glyph, click, disabled}: {
  label: string, icon: LucideIcon, click: (e: MouseEvent<HTMLButtonElement>) => void, disabled?: boolean
}) {
  return <button className="square" title={label} aria-label={label} onClick={click} disabled={disabled}>
    <Glyph aria-hidden/>
  </button>
}

export function start(app: SpaceWindow, kind: 'folder' | 'note' | 'rename', dir = '', entry?: Entry) {
  app.creating = {kind, dir, entry}
  app.error = ''
  if (dir) app.expanded.add(dir)
  app.panel('files', true)
}

export function closePanel(app: SpaceWindow, name: 'chat' | 'files') {
  app.panel(name, false)
  document.querySelector<HTMLElement>('main [aria-selected=true], main .welcome button')?.focus()
}

function NameField({app}: {app: SpaceWindow}) {
  const {kind, dir, entry} = app.creating!
  const note = kind === 'note' || entry && !entry.dir && notePath(entry.path)
  const view = entry && !entry.dir && viewPath(entry.path)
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
  async function submit(name: string) {
    const stem = view ? name.trim().replace(/\.view\.md$/i, '') : note ? name.trim().replace(/\.md$/i, '') : name.trim()
    if (!stem || /^[.]|[\\/:*?"<>|]/.test(stem)) throw Error('Choose a valid name.')
    const path = join(dir, stem + (view ? '.view.md' : note ? '.md' : ''))
    if (app.data.tree.some(e => e.path !== entry?.path && e.path.toLowerCase() === path.toLowerCase()))
      throw Error('That name is already in use.')
    await app.save()
    if (entry) {
      if (path !== entry.path) await app.mutate('move', {path: entry.path, base: entry.rev, to: path})
    } else if (note) {
      await app.mutate('save', {path, text: '', base: 'absent'})
      await app.open(path, false, undefined, true)
    } else await app.mutate('mkdir', {path})
    app.creating = undefined
  }
  return <form onSubmit={event => {
    event.preventDefault()
    const name = input.current!.value
    app.run(() => submit(name))
  }}>
    <input autoFocus ref={input} aria-label={entry ? 'Rename' : note ? 'Note name' : 'Folder name'}
      placeholder={'New ' + kind} required autoComplete="off"
      defaultValue={entry ? note || view ? title(entry.path) : entry.path.split('/').at(-1) : ''}
      onKeyDown={e => {
        if (e.key === 'Escape') { e.stopPropagation(); app.creating = undefined; app.error = ''; app.changed() }
      }}/>
    {count !== undefined && <small>{count} {count === 1 ? 'note needs' : 'notes need'} link updates</small>}
    {app.error && <div role="alert">{app.error}</div>}
  </form>
}

type Menu = {entry: Entry, x: number, y: number, anchor: HTMLElement}
function Actions({app, menu, close, move}: {
  app: SpaceWindow, menu: Menu, close: () => void, move: (entry: Entry, to: string) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<'icons' | 'move'>()
  const {entry, anchor, x, y} = menu
  const {path, dir, rev} = entry
  const note = !dir && notePath(path)
  const saved = !dir && viewPath(path)
  useEffect(() => {
    const node = ref.current!
    node.style.left = Math.max(6, Math.min(x, innerWidth - node.offsetWidth - 8)) + 'px'
    node.style.top = Math.max(6, Math.min(y, innerHeight - node.offsetHeight - 8)) + 'px'
    node.querySelector('button')?.focus()
  }, [view, menu])
  useEffect(() => {
    function away(event: Event) {
      if (!ref.current?.contains(event.target as Node)) close()
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  })
  function icon(name: string) {
    close()
    app.run(async () => { await app.mutate('icon', {path, icon: name}) })
  }
  return <div className="file-menu" ref={ref} aria-label={path + ' actions'} onKeyDown={event => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      if (view) setView(undefined)
      else { close(); anchor.focus() }
    }
    const items = [...event.currentTarget.querySelectorAll('button')]
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const index = items.indexOf(document.activeElement as HTMLButtonElement)
      items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
    }
  }}>
    {view === 'icons' ? <>
      <button onClick={() => icon('')}>Use default</button>
      <div className="icons">{Object.entries(icons).map(([name, glyph]) =>
        <Icon key={name} label={name} icon={glyph} click={() => icon(name)}/>)}</div>
    </> : view === 'move' ? <>
      <button onClick={() => setView(undefined)}>Back</button>
      {['', ...app.data.tree.filter(e => e.dir && (app.space || e.path.split('/')[0] !== '.space')).map(e => e.path)]
        .filter(p => p !== parent(path) && p !== path && !p.startsWith(path + '/'))
        .map(p => <button key={p} title={p || 'Workspace root'} onClick={() => {close(); move(entry, p)}}>
          <Folder/><span className="ellipsis">{p || 'Workspace root'}</span>
        </button>)}
    </> : <>
      {saved && <button onClick={() => { close(); app.run(() => app.open(path)) }}>Open</button>}
      {(note || saved) && <button onClick={() => { close(); app.run(() => app.open(path, true)) }}>Open in new tab</button>}
      {dir && <button onClick={() => { close(); start(app, 'folder', path) }}>New folder</button>}
      {path !== '.space' && <>
        <button onClick={() => { close(); start(app, 'rename', parent(path), entry) }}>Rename</button>
        {dir && <button onClick={() => setView('icons')}>Change icon</button>}
        <button onClick={() => setView('move')}>Move to<ChevronRight/></button>
        <button className="danger" onClick={() => {
          close()
          app.run(async () => { await app.save(); await app.mutate('delete', {path, base: rev}) })
        }}>Delete {dir ? 'folder' : note ? 'note' : saved ? 'view' : 'attachment'}</button>
      </>}
    </>}
  </div>
}

const dragKey = 'application/x-space-path'
export function Files({entries, app}: {entries: Entry[], app: SpaceWindow}) {
  const [menu, setMenu] = useState<Menu>()
  const [target, setTarget] = useState<string>()
  const drag = useRef<{entry: Entry, opened: Set<string>, timer?: ReturnType<typeof setTimeout>} | null>(null)
  useEffect(() => {
    if (app.folder) document.querySelector('.tree-item[aria-current="true"]')?.scrollIntoView({block:'nearest'})
  },[app.folder])
  const folders = new Map<string, Entry[]>()
  for (const item of entries) {
    const dir = parent(item.path)
    if (!folders.has(dir)) folders.set(dir, [])
    folders.get(dir)!.push(item)
  }
  for (const group of folders.values()) {
    group.sort((a, b) => Number(b.dir) - Number(a.dir) || a.path.localeCompare(b.path, 'en'))
  }

  function show(entry: Entry, anchor: HTMLElement) {
    const row = anchor.closest('.tree-row')!.getBoundingClientRect()
    setMenu({entry, x: row.right + 4, y: row.top, anchor})
  }
  function move(entry: Entry, to: string) {
    if (parent(entry.path) === to) return
    app.run(async () => {
      await app.save()
      await app.mutate('move', {path: entry.path, base: entry.rev, to: join(to, entry.path.split('/').at(-1)!)})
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
    if (dir === state.entry.path || dir.startsWith(state.entry.path + '/')) return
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
        const FolderIcon = Object.hasOwn(icons, app.data.icons[path]) ? icons[app.data.icons[path]] : Folder
        const image = /\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(path)
        return <div key={path}>
          {creating?.entry?.path === path ? <NameField app={app}/> :
            <div className={'tree-row' + (target === path ? ' drop' : '')}
              draggable={path !== '.space'} onDragStart={e => {
                e.dataTransfer.setData(dragKey, path)
                e.dataTransfer.effectAllowed = 'copyMove'
                drag.current = {entry, opened: new Set()}
              }}
              onDragOver={e => over(e, dir ? path : folder)}
              onDragEnd={() => finish(true)}
              onContextMenu={e => {e.preventDefault(); show(entry, e.currentTarget.querySelector('button')!)}}
              onKeyDown={e => {
                if (e.key === 'Shift' || e.target === e.currentTarget) return
                if (e.key === 'F2' && path !== '.space') { e.preventDefault(); start(app, 'rename', folder, entry) }
                if (e.shiftKey && e.key === 'F10') { e.preventDefault(); show(entry, e.target as HTMLElement) }
              }}>
              <button className="tree-item" title={path} aria-disabled={!dir && !note && !saved}
                onClick={e => {
                  if (dir) {
                    app.folder = path
                    if (open) app.expanded.delete(path)
                    else app.expanded.add(path)
                    app.changed()
                  } else if (note || saved) app.run(() => app.open(path, e.ctrlKey || e.metaKey))
                }}
                aria-current={app.folder ? app.folder === path || undefined : app.page?.path === path ? 'page' : undefined}
                aria-expanded={dir ? open : undefined}>
                {dir ? <>{open ? <ChevronDown/> : <ChevronRight/>}<FolderIcon/></> :
                  note ? <FileText/> : saved ? <PanelsTopLeft/> : image ? <FileImage/> : <File/>}
                <span className="ellipsis">{note || saved ? title(path) : path.split('/').at(-1)}</span>
              </button>
              {dir && <Icon label={'New note in ' + path} icon={Plus} click={() => start(app, 'note', path)}/>}
              <Icon label={'Actions for ' + path} icon={Ellipsis} click={e => show(entry, e.currentTarget)}/>
            </div>}
          {dir && open && <div className="children">{tree(path)}</div>}
        </div>
      })}
    </>
  }

  return <aside aria-label="Files" className="panel files" style={{flexBasis: app.filesWidth || undefined}}>
    <header className="toolbar">
      <strong>Files</strong>
      <Icon label="New note at root" icon={FilePlus2} click={() => start(app, 'note')}/>
      <Icon label="New folder" icon={FolderPlus} click={() => start(app, 'folder')}/>
      <Icon label="Hide Files" icon={PanelLeftClose} click={() => closePanel(app, 'files')}/>
    </header>
    <div className={'tree scroll' + (target === '' ? ' drop' : '')} onDragOver={e => over(e, '')} onDrop={drop}>
      {!app.creating && !entries.length && app.link.connected && <div className="empty">No files yet</div>}
      {tree('')}
    </div>
    <footer><Folder/><strong className="ellipsis">{app.link.session?.name}</strong>
      <Icon label={(app.space ? 'Hide' : 'Show') + ' .space folder'} icon={app.space ? EyeOff : Eye}
        click={() => { app.space = !app.space; app.changed() }}/>
    </footer>
    {menu && <Actions app={app} menu={menu} close={() => setMenu(undefined)} move={move}/>}
  </aside>
}
