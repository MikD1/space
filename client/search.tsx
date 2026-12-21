import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { BookOpen, PanelsTopLeft, ArrowDown, ArrowUp, CornerDownLeft, Eye, EyeOff, FileText, History, ListChecks,
  MessageSquare, PanelLeft, Search, SquareTerminal, X, type LucideIcon } from 'lucide-react'
import type { SpaceWindow } from './window.ts'
import type { SearchHit, SearchResult } from '../shared/search.ts'
import type { WindowState } from '../shared/api.ts'
import { Coverage } from './tasks.tsx'
import './search.css'

const groups = ['All','Notes','Chats','Commands'] as const
const fold = (s:string) => s.toLowerCase().replaceAll('ё','е')
type Choice = {
  title:string, meta?:string, icon:LucideIcon, hit?:SearchHit,
  group:'Commands'|'Chats'|'Notes', run:(newTab:boolean) => Promise<void> | void
}

type Props = {
  app: SpaceWindow
  ask?: (query:string) => void
  message?: (hit:SearchHit) => void
  children?:ReactNode
}

function Excerpt({hit}:{hit:SearchHit}) {
  const {excerpt,highlight,length} = hit
  if (highlight < 0 || !length) return <>{excerpt}</>
  return <>{excerpt.slice(0,highlight)}<mark>{excerpt.slice(highlight,highlight+length)}</mark>
    {excerpt.slice(highlight+length)}</>
}

export function SearchSpace({app,ask,message,children}:Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const active = useRef<HTMLButtonElement>(null)
  const {query,group = 'All'} = app.overlay!
  const term = query.trim()
  const [selected,select] = useState(0)
  const [error,setError] = useState('')
  const [hint,setHint] = useState('')
  const [cursor,page] = useState(0)
  const [response,update] = useState<{key:string, result:SearchResult}>()
  const key = JSON.stringify([term,group,cursor])
  const result = response?.key === key ? response.result : undefined

  useLayoutEffect(() => {
    dialog.current!.showModal()
    input.current!.focus()
    input.current!.select()
  },[])
  useEffect(() => {
    if (group === 'Commands' || !app.link.connected) return
    if (term.length > 256) { setHint('Use up to 256 characters for local search.'); return }
    let live = true
    const scope = group === 'Notes' ? 'notes' : group === 'Chats' ? 'chats' : 'all'
    const timer = setTimeout(() => {
      void app.link.call<SearchResult>('search',{query:term,scope,limit:40,cursor}).then(result => {
        if (!live) return
        if (cursor && !result.items.length) { page(0); select(0); return }
        update({key,result})
        setError('')
      }).catch(e => { if (live) setError(e.message) })
    },30)
    return () => { live = false; clearTimeout(timer) }
  },[key,app.data,app.link.connected,app.link.indexVersion])

  function close() {
    app.overlay = undefined
    app.changed()
  }
  function change(text:string,filter = group) {
    app.overlay = {query:text,group:filter}
    page(0)
    select(0)
    update(undefined)
    setHint('')
    setError('')
    app.changed()
    input.current?.focus()
  }

  const choices:Choice[] = [{
    group:'Commands',icon:SquareTerminal,title:'Ask Codex',meta:term ? 'One-time request' : 'Type a request',
    run:() => {
      if (!term) { input.current?.focus(); return }
      if (ask) ask(term)
      else setHint('Codex is disconnected. Your local results are available below.')
    }
  }]
  function command(title:string,icon:LucideIcon,action:string, args:object={}) {
    if (group !== 'Commands' && group !== 'All' || !fold(title).includes(fold(term))) return
    choices.push({title,icon,group:'Commands',run:async newTab => {
      close()
      const {revision} = await app.link.call<WindowState>('inspect')
      await app.link.call('command',{action,revision,args: ['tasks','example'].includes(action) ? {...args,newTab} : args})
    }})
  }
  command('Open tasks',ListChecks,'tasks')
  command('Bookshelf',BookOpen,'example',{implementation:'bookshelf'})
  command('Task overview',ListChecks,'example',{implementation:'overview'})
  if (['All','Commands'].includes(group) && 'open custom view'.includes(fold(term))) {
    choices.push({title:'Open custom view',icon:PanelsTopLeft,group:'Commands',run:newTab => {
      app.choosingView = {newTab}
      close()
    }})
  }
  command('Change history',History,'history')
  command(app.space ? 'Hide .space folder' : 'Show .space folder',app.space ? EyeOff : Eye,'space',{show:!app.space})
  command(app.files ? 'Hide Files' : 'Show Files',PanelLeft,'files',{show:!app.files})
  command(app.chat ? 'Hide Chat' : 'Show Chat',MessageSquare,'chat',{show:!app.chat})
  for (const kind of ['note','chat']) {
    for (const hit of result?.items ?? []) {
      if (hit.kind !== kind) continue
      const chat = kind === 'chat'
      choices.push({group:chat?'Chats':'Notes',title:hit.title,icon:chat?MessageSquare:FileText,hit,
        meta: chat ? 'Message' : hit.path.split('/').slice(0,-1).join('/'),
        run:newTab => {
          if (chat) {
            if (message) message(hit)
            else setHint('Open Chat to follow this message when conversations are connected.')
          } else {
            close()
            app.run(async () => {
              const disk = await app.link.call<{rev:string}>('read',{path:hit.path})
              if (disk.rev !== hit.rev) throw Error('This search result changed. Search again.')
              await app.open(hit.path,newTab,hit.to > hit.from ? [hit.from,hit.to] : undefined,false,false,true)
            })
          }
        }})
    }
  }
  const position = Math.min(selected,choices.length-1)
  useLayoutEffect(() => {active.current?.scrollIntoView({block:'nearest'})},[position,key])
  function choose(index:number,newTab:boolean) {
    void Promise.resolve(choices[index].run(newTab)).catch(e => {
      if (app.overlay) setError(e.message)
      else {app.error = e.message; app.changed()}
    })
  }
  return <dialog className="chooser" aria-label="Search Space" ref={dialog} onClose={close}
    onClick={e => { if (e.target === dialog.current) close() }}>
    <div className="query"><Search/>
      <input ref={input} role="combobox" aria-label="Search Space" placeholder="Ask Codex, search or run a command…"
        aria-expanded="true" aria-controls="choices" aria-activedescendant={'choice-'+position}
        autoComplete="off" spellCheck={false} value={query} onChange={e => change(e.target.value)}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return
          if (['ArrowDown','ArrowUp'].includes(e.key)) {
            e.preventDefault()
            select((position + choices.length + (e.key === 'ArrowDown' ? 1 : -1)) % choices.length)
          }
          if (e.key === 'Enter') {e.preventDefault(); choose(position,e.metaKey || e.ctrlKey)}
        }}/>
      {query && <button className="square" aria-label="Clear search" title="Clear search" onClick={() => change('')}><X/></button>}
      <button onClick={close} aria-label="Close search" title="Close search"><kbd>Esc</kbd></button>
    </div>
    <div className="search-scopes">{groups.map(name =>
      <button key={name} aria-pressed={name === group} onClick={() => change(query,name)}>{name}</button>)}</div>
    {children}
    {(hint || error || !app.link.connected) && <div className="banner" role="status">{error || hint || 'Disconnected'}</div>}
    {result && <Coverage app={app} coverage={result.coverage}/>}
    <div id="choices" role="listbox" aria-label="Results" className="scroll">
      {(['Commands','Notes','Chats'] as const).map(section => {
        const rows = choices.map((c,i) => ({...c,i})).filter(c => c.group === section)
        if (!rows.length) return null
        return <section role="group" aria-label={section} key={section}><h3>{section} <span>{rows.length}</span></h3>
          {rows.map(({title,icon:Glyph,meta,i,hit}) =>
            <button type="button" className="match" key={i} id={'choice-'+i} role="option" aria-selected={position===i}
              ref={position === i ? active : undefined} onClick={e => choose(i,e.ctrlKey || e.metaKey)} tabIndex={-1}>
              <Glyph/><span><span className="match-title"><strong>{title}</strong><small>{meta}</small></span>
                {hit && <span className="excerpt"><Excerpt hit={hit}/></span>}</span>
            </button>)}
        </section>
      })}
      {!cursor && result && !result.coverage.partial && choices.length === 1 && <p>No local matches</p>}
    </div>
    <footer>
      <span>{choices.length} {choices.length === 1 ? 'result':'results'}</span>
      {cursor > 0 && <button onClick={() => { page(Math.max(0,cursor-40)); select(0) }}>Previous</button>}
      {result?.next !== undefined && <button onClick={() => { page(result.next!); select(0) }}>Next</button>}
      <div className="tools"><kbd><ArrowUp/></kbd><kbd><ArrowDown/></kbd> Navigate
        <kbd><CornerDownLeft/></kbd>{position ? 'Open' : 'Ask'}</div>
    </footer>
  </dialog>
}
