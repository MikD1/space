import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowLeft, ArrowUp, Check, ChevronDown, ChevronRight, FileText, Link2, LoaderCircle, MessageSquareText,
  PanelRight, Pin, Search, SquarePen, SquareTerminal, X } from 'lucide-react'
import type { Chat, ChatMessage, Job } from '../shared/agent.ts'
import { localDate } from '../shared/markdown.ts'
import type { Agent } from './agent.ts'
import { attention } from './agent.ts'
import { AgentError, Card, Connect, Progress } from './assignment.tsx'
import { Markdown, useLocalDay } from './editor.tsx'
import { Icon, closePanel } from './files.tsx'
import { historyDay } from './history.tsx'
import { Quotation, useMentions } from './prompt.tsx'
import { ModelPicker } from './model-picker.tsx'
import { notePath, title, type SpaceWindow } from './window.ts'
import './chat.css'

type Props = {app:SpaceWindow}

export function Indicator({job}:{job?:Job}) {
  if (!job) return null
  const label = job.status === 'waiting' ? 'Needs your input' : job.status === 'interrupted' ? 'Interrupted' : 'Working'
  return <span className={'indicator ' + job.status} role="status" title={label}>{label === 'Working' ? '…' : '?'}</span>
}

function HistoryList({app}:Props) {
  const agent = app.agent
  const today = useLocalDay()
  const jobs = Map.groupBy(agent.chats,j => j.conversation)
  const drafts = agent.unsent
  return <div className="conversation-list scroll">
    <header>
      <h3>Recent conversations</h3>
      <button className="action" onClick={() => app.showSearch('','Chats')}><Search/>Search chats</button>
    </header>
    {!agent.state.chats.length && !drafts.length && <p>No conversations yet</p>}
    {drafts.map(([id,draft]) => <button className="history-row" key={id} aria-label={'Draft · ' + draft.text}
      onClick={() => agent.show(id)}>
      <strong>Draft</strong><span className="preview">{draft.text}</span>
    </button>)}
    {agent.state.chats.map(({id,title,preview}) => {
      const recent = jobs.get(id) ?? []
      const date = recent.length ? new Date(recent[0].time) : undefined
      return <button className="history-row" key={id} title={title} aria-label={title} aria-description={preview}
        onClick={() => agent.show(id)}>
        <span>
          <strong>{title}</strong>
          <Indicator job={attention(recent)}/>
          {date && !Number.isNaN(date.getTime()) && <time dateTime={recent[0].time} title={date.toLocaleString('en')}>
            {historyDay(localDate(date),today)}
          </time>}
        </span>
        {preview && <span className="preview">{preview}</span>}
      </button>
    })}
  </div>
}

function ResultsNav({app}:Props) {
  const {agent} = app
  const results = agent.target?.results
  if (!results) return null
  const {index,hits,overlay} = results
  const move = (delta:number) => agent.match({...results,index:(index + delta + hits.length) % hits.length})
  return <div className="results-nav">
    <button className="action" onClick={() => { app.overlay = overlay; app.changed() }}><ArrowLeft/>Results</button>
    <div className="tools">
      <span>{index+1} of {hits.length}</span>
      <Icon label="Previous match" icon={ArrowUp} disabled={hits.length < 2} click={() => move(-1)}/>
      <Icon label="Next match" icon={ArrowDown} disabled={hits.length < 2} click={() => move(1)}/>
      <Icon label="Close matches" icon={X} click={() => { agent.target = undefined; app.changed() }}/>
    </div>
  </div>
}

function Message({app,message,selected}:Props & {message:ChatMessage,selected:boolean}) {
  const [copied,mark] = useState(false)
  const [fallback,set] = useState('')
  const {id,text,role,quote} = message
  const {agent} = app
  const results = selected ? agent.target?.results : undefined
  const hit = results?.hits[results.index]
  async function copy() {
    const link = '[Chat message](space:chat/' + agent.id + '/' + id + ')'
    try {
      await navigator.clipboard.writeText(link)
      mark(true)
      setTimeout(() => mark(false),1800)
    } catch { set(link) }
  }
  return <article className={'message ' + role} data-message={id} aria-current={selected || undefined}
    aria-label={role === 'assistant' ? 'Codex' : 'You'}>
    {quote && <details>
      <summary title={quote.path}>{title(quote.path)}</summary>
      <blockquote>{quote.text}</blockquote>
    </details>}
    <Markdown app={app} text={text} hit={hit} showImages={role === 'assistant'}/>
    {fallback && <input readOnly aria-label="Message link" value={fallback} onFocus={e => e.currentTarget.select()}/>}
    <Icon icon={copied ? Check : Link2} label={copied ? 'Copied' : 'Copy message link'} click={copy}/>
  </article>
}

const commentary = (m:ChatMessage) => m.role === 'assistant' && m.phase === 'commentary' && !m.question

// The transcript and the live snapshot can briefly include the same message
// when Codex pauses or finishes. Keep the saved copy in its original place.
function messageGroups(saved:ChatMessage[],stream:ChatMessage[] = []) {
  const ids = new Set(saved.map(m => m.id))
  const live = stream.filter(m => !ids.has(m.id))
  const groups:ChatMessage[][] = []
  for (const message of [...saved,...live]) {
    const previous = groups.at(-1)
    if (previous && !message.startsGroup && commentary(message) && commentary(previous[0]) &&
        message.assignment === previous[0].assignment)
      previous.push(message)
    else groups.push([message])
  }
  return groups
}

function Activity({app,updates,progress,answer}:Props & {updates:ChatMessage[],progress?:string,answer:boolean}) {
  const ref = useRef<HTMLDetailsElement>(null)
  const live = !!progress
  useLayoutEffect(() => {
    if (!live) ref.current!.open = false
  },[live])
  return <>
    <details className="activity" ref={ref}>
      <summary>{live
        ? <><LoaderCircle/><span role="status">{progress}</span><ChevronRight/></>
        : <><ChevronRight/>Activity · {updates.length} {updates.length === 1 ? 'update' : 'updates'}</>}
      </summary>
      <div className="activity-items">
        {updates.map(message => <Message key={message.id} app={app} message={message}
          selected={app.agent.target?.message === message.id}/>)}
      </div>
    </details>
    {live && <p className="activity-preview">{updates.at(-1)!.text}</p>}
    {answer && <h2 className="answer-heading">Answer</h2>}
  </>
}

function Assignment({app,job,last,statusShown}:Props & {job:Job,last?:ChatMessage,statusShown?:boolean}) {
  const rows = app.data.history.filter(r => r.assignment === job.id)
  return <div data-assignment={job.id}>
    <Progress app={app} job={job} statusShown={statusShown}
      questionShown={last?.role === 'assistant' && !commentary(last) && last.text === job.question}/>
    <Card app={app} job={job} rows={rows}/>
  </div>
}

function Transcript({app}:Props) {
  const {agent} = app
  const {id,draft,target,current} = agent
  const [snapshot,set] = useState<{chat?:Chat,stream?:ChatMessage[]}>({})
  const {chat} = snapshot
  const [error,fail] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  const revealed = useRef<Agent['target']>(undefined)
  const jobs = agent.chats.filter(j => j.conversation === id)
  const stream = jobs.find(j => j.stream)?.stream
  const groups = messageGroups(chat?.messages ?? [],stream ?? snapshot.stream)
  const last = new Map(groups.map(group => [group[0].assignment,group]))
  const assignments = new Map(jobs.map(j => [j.id,j]))
  useEffect(() => {
    if (!current || !app.link.connected) return
    // Keep the last visible text when the job clears its stream until the
    // saved transcript arrives, including across a pause for input.
    if (stream) set(previous => ({chat:previous.chat,stream}))
    let live = true
    void agent.transcript(id).then(chat => {
      if (live) { set({chat,stream}); fail('') }
    }).catch(e => { if (live) fail(e.message) })
    return () => { live = false }
  },[id,agent.state,app.link.connected])
  useLayoutEffect(() => {
    const area = ref.current!
    if (!chat) return
    if (target && revealed.current !== target) {
      const match = [...area.querySelectorAll<HTMLElement>('[data-message],[data-assignment]')].find(el =>
        target.message ? el.dataset.message === target.message :
          target.assignment && el.dataset.assignment === target.assignment)
      if (match) {
        revealed.current = target
        const activity = match.closest<HTMLDetailsElement>('details.activity')
        if (activity) activity.open = true
        const destination = match.querySelector('mark') ?? match
        destination.scrollIntoView({block:'center'})
        draft.scroll = area.scrollTop
        return
      }
    }
    if (draft.scroll === undefined) area.scrollTop = area.scrollHeight
    else if (!revealed.current) area.scrollTop = draft.scroll
  },[chat,target,agent.state])
  // Keep the assignment as a keyed sibling so appending a message preserves
  // the focused answer field and the user's expanded change card.
  const rows:ReactNode[] = []
  groups.forEach((group,i) => {
    const message = group[0], next = groups[i+1]?.[0]
    const job = message.assignment && last.get(message.assignment) === group && assignments.get(message.assignment)
    const live = !!job && job.status === 'running' && commentary(message) && job.stream?.at(-1)?.id === group.at(-1)!.id
    if (commentary(message)) {
      const answer = next?.role === 'assistant' && !next.question && !next.startsGroup &&
        !commentary(next) && next.assignment === message.assignment
      rows.push(<Activity key={message.id} app={app} updates={group} answer={answer}
        progress={live ? job.progress || 'Working' : undefined}/>)
    } else rows.push(<Message key={message.id} app={app} message={message} selected={target?.message === message.id}/>)
    if (job) rows.push(<Assignment key={'job:'+job.id} app={app} job={job} last={group.at(-1)} statusShown={live}/>)
  })
  for (const job of jobs) {
    if (!last.has(job.id)) rows.push(<Assignment key={'job:'+job.id} app={app} job={job}/>)
  }
  return <div className="transcript scroll" ref={ref} onScroll={e => {
    const area = e.currentTarget
    draft.scroll = area.scrollTop + area.clientHeight >= area.scrollHeight - 4 ? undefined : area.scrollTop
  }}>
    {error && <p role="alert">{error}</p>}
    {!current && target?.message && <p role="alert">Conversation unavailable.</p>}
    {current && !chat && !error && <p>Loading conversation…</p>}
    {chat && target?.message && !groups.some(group => group.some(m => m.id === target.message)) &&
      <p role="alert">Message unavailable.</p>}
    {!current && !target?.message && <section className="intro">
      <h2>Start a conversation</h2>
      <p>Ask about your notes, organize a folder or capture a decision. Type @ to mention a note.</p>
    </section>}
    {rows}
  </div>
}

function Composer({app}:Props) {
  const input = useRef<HTMLTextAreaElement>(null)
  const {agent} = app
  const {draft} = agent
  const mentions = useMentions(app,draft,input,text => { draft.text = text; app.changed() })
  const disabled = !app.link.connected || !draft.text.trim() || !!agent.active || agent.busy
  const send = () => { if (!disabled) agent.send() }
  return <div className="composer">
    {mentions.list}
    <Quotation app={app} prompt={draft}/>
    <textarea aria-controls={mentions.controls} aria-activedescendant={mentions.active}
      aria-label="Message Codex" placeholder="Message Codex" rows={2}
      ref={input} value={draft.text} onChange={e => mentions.change(e.target)}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing || mentions.key(e)) return
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() }
      }}/>
    <footer>
      {!agent.pin && app.draft && notePath(app.draft.path) && <button className="pin-current square" aria-label="Pin current note"
        title={'Pin current note · ' + app.draft.path}
        onClick={() => agent.run(() => agent.pinTo(app.draft!.path))}><Pin/></button>}
      <ModelPicker app={app} chat/>
      <button className="primary square" aria-label="Send" title="Send" disabled={disabled} onClick={send}><ArrowUp/></button>
    </footer>
  </div>
}

export function ChatPanel({app,covered}:Props & {covered:boolean}) {
  const {agent} = app
  const {state,id,pin,current,browsing} = agent
  const name = current?.title || 'Chat'
  const intro = !state.connected && !current && !pin && !agent.target && !agent.chats.some(j => j.conversation === id)
  return <aside aria-label="Chat" className="panel chat" inert={covered} style={{flexBasis: app.chatWidth || undefined}}>
    <header className="toolbar">
      <button className={browsing ? 'square' : 'chat-switch'} aria-label={browsing ? 'Back to chat' : 'Chat history'}
        title={browsing ? 'Back to chat' : name} onClick={() => { agent.browsing = !browsing; app.changed() }}>
        {browsing ? <ArrowLeft/> : <>
          <MessageSquareText/><span className="ellipsis">{name}</span>
          <Indicator job={attention(agent.chats.filter(job => job.conversation !== id))}/>
          <ChevronDown/>
        </>}
      </button>
      {browsing && <strong>Chats</strong>}
      {!browsing && state.connected && app.link.connected && <span className="agent-label" title="Codex connected">Codex</span>}
      <div className="tools">
        <Icon label="New chat" icon={SquarePen} click={() => agent.show(crypto.randomUUID())}/>
        <Icon label="Hide Chat" icon={PanelRight} click={() => closePanel(app,'chat')}/>
      </div>
    </header>
    {browsing ? <HistoryList app={app}/> : intro ? <div className="connection scroll">
      <section className="intro">
        <span className="agent-icon"><SquareTerminal/></span>
        <h2>Codex connection</h2>
        <Quotation app={app} prompt={agent.draft}/>
        <AgentError app={app}/>
        <Connect app={app}/>
      </section>
    </div> : <>
      {pin && <div className="pinned">
        <span>Pinned note</span>
        <button className="action" title={pin} onClick={e => app.run(() => app.open(pin,e.metaKey || e.ctrlKey))}>
          <FileText/><span className="ellipsis">{title(pin)}</span>
        </button>
        <Icon label="Unpin note" icon={X} click={() => agent.run(() => agent.pinTo(null))}/>
      </div>}
      <ResultsNav app={app}/>
      <Transcript app={app} key={id}/>
      <AgentError app={app}/>
      {state.connected ? <Composer app={app} key={'composer-'+id}/> : <>
        <Quotation app={app} prompt={agent.draft}/>
        <Connect app={app}/>
      </>}
    </>}
  </aside>
}
