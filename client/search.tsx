import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, CornerDownLeft, Eye, EyeOff, FileSpreadsheet, FileText, History,
  MessageSquareText, PanelLeft, Search, SquareTerminal, X, type LucideIcon } from 'lucide-react'
import type { SpaceWindow } from './window.ts'
import { fold, matchRange, type SearchHit, type SearchResult, type Coverage as Scope } from '../shared/search.ts'
import type { FileStat, WindowState } from '../shared/api.ts'
import { viewIcon } from './view-icons.ts'
import { pending } from './agent.ts'
import { AgentError, Connect, Explanation, Progress } from './assignment.tsx'
import { Quotation, useMentions } from './prompt.tsx'
import './search.css'

const groups = ['All','Notes','Chats','CSV','Views','Commands'] as const
const sections = ['Commands','Notes','Chats','CSV','Views'] as const
type Choice = {
  title:string, meta?:string, icon:LucideIcon, hit?:SearchHit,
  group:typeof sections[number], run:(newTab:boolean) => Promise<void> | void
}
type View = {implementation:string,name:string,icon:string}

function Coverage({app, coverage}: {app: SpaceWindow, coverage: Scope}) {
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

function highlight(text:string, start:number, length:number) {
  if (start < 0 || !length) return text
  return <>{text.slice(0,start)}<mark>{text.slice(start,start+length)}</mark>{text.slice(start+length)}</>
}

function highlightedTitle(title:string, term:string) {
  const {begin,end} = matchRange(title,fold(term))
  return highlight(title,begin,end-begin)
}

export function SearchSpace({app}:{app:SpaceWindow}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const active = useRef<HTMLButtonElement>(null)
  const overlay = app.overlay!
  const {query,group = 'All'} = overlay
  const browsingViews = group === 'Views'
  const {agent} = app
  const [disclose,explain] = useState(false)
  const jobs = agent.overlays.filter(j => j.id === agent.overlayJob || pending(j) || j.status === 'interrupted')
  const term = query.trim()
  const [selected,select] = useState(overlay.selected ?? 0)
  const [error,setError] = useState('')
  const [hint,setHint] = useState('')
  const [cursor,page] = useState(overlay.cursor ?? 0)
  const [response,update] = useState<{key:string, result:SearchResult}>()
  const [views,setViews] = useState<View[]>()
  const key = JSON.stringify([term,group,cursor])
  const result = response?.key === key ? response.result : undefined
  const mentions = useMentions(app,overlay,input,text => change(text))

  useLayoutEffect(() => {
    dialog.current!.showModal()
    input.current!.focus()
    input.current!.select()
  },[])
  useEffect(() => {
    if (!browsingViews || !app.link.connected) { setViews(undefined); return }
    let live = true
    void app.link.call<View[]>('views').then(entries => {
      if (live) {setViews(entries); setError('')}
    }).catch(e => { if (live) setError(e.message) })
    return () => { live = false }
  },[browsingViews,app.data,app.link.connected])
  useEffect(() => {
    if (group === 'Commands' || browsingViews || !app.link.connected) return
    if (term.length > 256) { setHint('Use up to 256 characters for local search.'); return }
    let live = true
    const scope = group.toLowerCase()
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
  function openRecord({path,rev,row,column}:Extract<SearchHit,{kind:'csv'}>,newTab:boolean) {
    const current = () => app.overlay === overlay && overlay.query === query && overlay.group === group
    app.run(async () => {
      if (!current()) return
      // Check before navigation can flush a different version of this table.
      const draft = app.drafts.get(path)
      if (draft && (draft.text !== draft.saved || draft.pending || draft.conflict !== undefined)) {
        setHint('Finish editing '+path+' before searching again.')
        return
      }
      try {
        await app.navigate({path,newTab,csvMatch:{row,column,rev}},() => {
          if (!current()) throw Error('Search closed.')
          close()
        })
      } catch (error) {
        if (!current()) return
        if (app.draft?.failure || app.draft?.conflict !== undefined) { close(); throw error }
        // The snapshot refresh after this action runs the query again.
        update(undefined)
        select(0)
        page(0)
        setHint('The table changed or is unavailable. Choose a result again.')
      }
    })
  }
  function change(text:string,filter = group) {
    if (filter !== group) mentions.clear()
    if (text !== query) {
      explain(false)
      if (overlay === agent.unsentOverlay) delete agent.unsentOverlay
      if (!jobs.some(pending)) agent.overlayJob = undefined
    }
    Object.assign(overlay,{query:text,group:filter})
    page(0)
    select(0)
    update(undefined)
    setHint('')
    setError('')
    app.changed()
    input.current?.focus()
  }

  const choices:Choice[] = browsingViews ? [] : [{
    group:'Commands',icon:SquareTerminal,title:'Ask Codex',meta:term ? 'One-time request' : 'Type a request',
    run:() => {
      if (!term) { input.current?.focus(); return }
      if (agent.state.connected) agent.send(overlay)
      else explain(true)
    }
  }]
  function command(title:string,icon:LucideIcon,action:string, args:object={}) {
    if (group !== 'Commands' && group !== 'All' || !fold(title).includes(fold(term))) return
    choices.push({title,icon,group:'Commands',run:async () => {
      // Focusing the overlay can start a save and change the window revision.
      if (action === 'history' && app.pendingSave) {
        await app.pendingSave
        if (app.overlay !== overlay) return
      }
      close()
      const {revision} = await app.link.call<WindowState>('inspect')
      await app.link.call('command',{action,revision,args})
    }})
  }
  if (browsingViews && views) {
    const counts = new Map<string,number>()
    for (const {name} of views) counts.set(fold(name),(counts.get(fold(name)) ?? 0)+1)
    for (const {name,implementation,icon} of views) {
      if (!fold(name).includes(fold(term))) continue
      const meta = counts.get(fold(name))! > 1 ? implementation : undefined
      choices.push({title:name,meta,icon:viewIcon(icon),group:'Views',run:newTab => {
        close()
        app.run(() => app.openView(implementation,newTab))
      }})
    }
  }
  command('Change history',History,'history')
  command(app.space ? 'Hide .space folder' : 'Show .space folder',app.space ? EyeOff : Eye,'space',{show:!app.space})
  command(app.files ? 'Hide Files' : 'Show Files',PanelLeft,'files',{show:!app.files})
  command(app.chat ? 'Hide Chat' : 'Open chat',MessageSquareText,'chat',{show:!app.chat})
  for (const kind of ['note','chat','csv']) {
    for (const hit of result?.items ?? []) {
      if (hit.kind !== kind) continue
      const folder = hit.path.split('/').slice(0,-1).join('/')
      if (hit.kind === 'csv') {
        choices.push({group:'CSV',title:hit.title,icon:FileSpreadsheet,hit,
          meta:'Row '+(hit.row+1)+(folder ? ' · '+folder : ''),run:newTab => openRecord(hit,newTab)})
        continue
      }
      const chat = kind === 'chat'
      choices.push({group:chat?'Chats':'Notes',title:hit.title,icon:chat?MessageSquareText:FileText,hit,
        meta: chat ? 'Message' : folder,
        run:newTab => {
          if (hit.kind === 'chat') {
            const hits = result!.items.filter(h => h.kind === 'chat')
            agent.match({overlay:{...overlay,cursor,selected:choices.findIndex(c => c.hit === hit)},hits,index:hits.indexOf(hit)})
          } else {
            close()
            app.run(async () => {
              const {ref} = await app.link.call<FileStat>('stat',{path:hit.path})
              if (ref.rev !== hit.rev) throw Error('This search result changed. Search again.')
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
      <input ref={input} role="combobox" aria-label="Search Space" placeholder={browsingViews ? 'Find a view' : 'Ask Codex or search Space'}
        aria-expanded="true" aria-controls={mentions.controls ?? 'choices'}
        aria-activedescendant={mentions.active ?? (position < 0 ? undefined : 'choice-'+position)}
        autoComplete="off" spellCheck={false} value={query} onChange={e => browsingViews ? change(e.target.value) : mentions.change(e.target)}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing || mentions.key(e) || !choices.length) return
          if (['ArrowDown','ArrowUp'].includes(e.key)) {
            e.preventDefault()
            select((position + choices.length + (e.key === 'ArrowDown' ? 1 : -1)) % choices.length)
          }
          if (e.key === 'Enter') {e.preventDefault(); choose(position,e.metaKey || e.ctrlKey)}
        }}/>
      {query && <button className="square" aria-label="Clear search" title="Clear search" onClick={() => {
        mentions.clear()
        delete overlay.mentions
        change('')
      }}><X/></button>}
      <button onClick={close} aria-label="Close search" title="Close search"><kbd>Esc</kbd></button>
    </div>
    {!browsingViews && <Quotation app={app} prompt={overlay}/>}
    <div className="search-scopes">{groups.map(name =>
      <button key={name} aria-pressed={name === group} onClick={() => change(query,name)}>{name}</button>)}</div>
    {mentions.list}
    {!browsingViews && (disclose || jobs.length > 0) && <section className="one-off" aria-label="Codex request">
      {!agent.state.connected && (disclose ? <>
        <Explanation/>
        <button className="primary" disabled={!app.link.connected || agent.busy || !term}
          onClick={() => agent.send(overlay)}>Connect and ask</button>
      </> : <Connect app={app}/>)}
      {jobs.map(job => <Progress key={job.id} app={app} job={job}/>)}
    </section>}
    <AgentError app={app}/>
    {(hint || error || !app.link.connected) && <div className="banner" role="status">{error || hint || 'Disconnected'}</div>}
    {result && <Coverage app={app} coverage={result.coverage}/>}
    <div id="choices" role="listbox" aria-label="Results" className="scroll">
      {sections.map(section => {
        const rows = choices.map((c,i) => ({...c,i})).filter(c => c.group === section)
        if (!rows.length) return null
        return <section role="group" aria-label={section} key={section}><h3>{section} <span>{rows.length}</span></h3>
          {rows.map(({title,icon:Glyph,meta,i,hit}) =>
            <button type="button" className="match" key={i} id={'choice-'+i} role="option" aria-selected={position===i}
              ref={position === i ? active : undefined} onClick={e => choose(i,e.ctrlKey || e.metaKey)} tabIndex={-1}>
              <Glyph/><span><span className="match-title">
                <strong>{browsingViews || hit && hit.kind !== 'csv' ? highlightedTitle(title,term) : title}</strong>
                <small>{meta}</small></span>
                {hit && (hit.kind === 'csv' || !hit.titleMatch || hit.to !== 0) &&
                  <span className="excerpt">{highlight(hit.excerpt,hit.highlight,hit.length)}</span>}</span>
            </button>)}
        </section>
      })}
      {!cursor && result && !result.coverage.partial && choices.length === 1 && <p>No local matches</p>}
      {browsingViews && !choices.length && !error && app.link.connected &&
        <p role="status">{views ? 'No matching views' : 'Loading views…'}</p>}
    </div>
    <footer>
      <span>{choices.length} {choices.length === 1 ? 'result':'results'}</span>
      {cursor > 0 && <button onClick={() => { page(Math.max(0,cursor-40)); select(0) }}>Previous</button>}
      {result?.next !== undefined && <button onClick={() => { page(result.next!); select(0) }}>Next</button>}
      {!!choices.length && <div className="tools"><kbd><ArrowUp/></kbd><kbd><ArrowDown/></kbd> Navigate
        <kbd><CornerDownLeft/></kbd>{browsingViews || position ? 'Open' : 'Ask'}</div>}
    </footer>
  </dialog>
}
