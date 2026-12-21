import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowUp, Check, History, Link2, MessageSquare, PanelRightClose,
  Pin, Plus, Search, Send, X } from 'lucide-react'
import type { Chat, ChatMessage, Job } from '../shared/agent.ts'
import type { Agent } from './agent.ts'
import { attention } from './agent.ts'
import { AgentError, Card, Connect, Progress } from './assignment.tsx'
import { Markdown } from './editor.tsx'
import { Icon, closePanel } from './files.tsx'
import { Quotation, useMentions } from './prompt.tsx'
import { title, type SpaceWindow } from './window.ts'
import './chat.css'

type Props = {app:SpaceWindow}

export function Indicator({job}:{job?:Job}) {
  if (!job) return null
  const label = job.status === 'waiting' ? 'Needs your input' : job.status === 'interrupted' ? 'Interrupted' : 'Working'
  return <span className={'indicator ' + job.status} role="status" title={label}>{label === 'Working' ? '…' : '?'}</span>
}

function HistoryList({app}:Props) {
  const agent = app.agent
  return <div className="conversation-list scroll">
    <button className="action" onClick={() => app.showSearch('','Chats')}><Search/>Search chats</button>
    {!agent.state.chats.length && !agent.unsent.length && <p>No conversations yet</p>}
    {agent.unsent.map(([id,draft]) => <button key={id} onClick={() => agent.show(id)}>
      <MessageSquare/><span className="ellipsis">Draft · {draft.text}</span>
    </button>)}
    {agent.state.chats.map(chat => {
      const job = attention(agent.chats.filter(j => j.conversation === chat.id))
      return <button key={chat.id} title={chat.title} onClick={() => agent.show(chat.id)}>
        <MessageSquare/><span className="ellipsis">{chat.title}</span><Indicator job={job}/>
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
  return <article className={'message ' + role} data-message={id} aria-current={selected || undefined}>
    <header>
      <strong>{role === 'assistant' ? 'Codex' : 'You'}</strong>
      <Icon icon={copied ? Check : Link2} label={copied ? 'Copied' : 'Copy message link'} click={copy}/>
    </header>
    {fallback && <input readOnly aria-label="Message link" value={fallback} onFocus={e => e.currentTarget.select()}/>}
    {quote && <details>
      <summary title={quote.path}>{title(quote.path)}</summary>
      <blockquote>{quote.text}</blockquote>
    </details>}
    <Markdown app={app} text={text} hit={hit}/>
  </article>
}

function Assignment({app,job,last}:Props & {job:Job,last?:ChatMessage}) {
  const rows = app.data.history.filter(r => r.assignment === job.id)
  return <div data-assignment={job.id}>
    <Progress app={app} job={job} questionShown={last?.role === 'assistant' && last.text === job.question}/>
    <Card app={app} job={job} rows={rows}/>
  </div>
}

function Transcript({app}:Props) {
  const {agent} = app
  const {id,draft,target,current} = agent
  const [chat,set] = useState<Chat>()
  const [error,fail] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  const revealed = useRef<Agent['target']>(undefined)
  const jobs = agent.chats.filter(j => j.conversation === id)
  const messages = chat?.messages ?? []
  const last = new Map(messages.map(m => [m.assignment,m.id]))
  const assignments = new Map(jobs.map(j => [j.id,j]))
  useEffect(() => {
    if (!current || !app.link.connected) return
    let live = true
    void agent.transcript(id).then(chat => {
      if (live) { set(chat); fail('') }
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
        const destination = match.querySelector('mark') ?? match
        destination.scrollIntoView({block:'center'})
        draft.scroll = area.scrollTop
        return
      }
    }
    if (draft.scroll === undefined) area.scrollTop = area.scrollHeight
    else if (!revealed.current) area.scrollTop = draft.scroll
  },[chat,target,agent.state])
  return <div className="transcript scroll" ref={ref} onScroll={e => {
    const area = e.currentTarget
    draft.scroll = area.scrollTop + area.clientHeight >= area.scrollHeight - 4 ? undefined : area.scrollTop
  }}>
    {error && <p role="alert">{error}</p>}
    {!current && target?.message && <p role="alert">Conversation unavailable.</p>}
    {current && !chat && !error && <p>Loading conversation…</p>}
    {chat && target?.message && !messages.some(m => m.id === target.message) &&
      <p role="alert">Message unavailable.</p>}
    {!current && !target?.message && <section className="intro">
      <MessageSquare/><h2>Start a conversation</h2>
      <p>Ask about your notes, organize a folder or capture a decision. Type @ to mention a note.</p>
    </section>}
    {messages.map(message => {
      const job = message.assignment && last.get(message.assignment) === message.id && assignments.get(message.assignment)
      return <Fragment key={message.id}>
        <Message app={app} message={message} selected={target?.message === message.id}/>
        {job && <Assignment app={app} job={job} last={message}/>}
      </Fragment>
    })}
    {jobs.filter(j => !last.has(j.id)).map(job => <Assignment key={job.id} app={app} job={job}/>)}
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
    <textarea aria-label="Message Codex" placeholder="Message Codex…" rows={2}
      ref={input} value={draft.text} onChange={e => mentions.change(e.target)}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing || mentions.key(e)) return
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() }
      }}/>
    <div>
      {!agent.pin && app.draft && <button className="pin-current" title={app.draft.path}
        onClick={() => agent.run(() => agent.pinTo(app.draft!.path))}><Pin/>Pin current note</button>}
      <button className="primary" aria-label="Send" disabled={disabled} onClick={send}><Send/>Send</button>
    </div>
  </div>
}

export function ChatPanel({app}:Props) {
  const {agent} = app
  const {state,id,pin,current,browsing} = agent
  return <aside aria-label="Chat" className="panel chat" style={{flexBasis: app.chatWidth || undefined}}>
    <header className="toolbar">
      {browsing && <Icon label="Back to chat" icon={ArrowLeft} click={() => agent.show(id)}/>}
      <strong className="ellipsis" title={current?.title}>{browsing ? 'Chat history' : current?.title || 'Chat'}</strong>
      {!browsing && <Icon label="Chat history" icon={History} click={() => { agent.browsing = true; app.changed() }}/>}
      <Icon label="New chat" icon={Plus} click={() => agent.show(crypto.randomUUID())}/>
      <Icon label="Hide Chat" icon={PanelRightClose} click={() => closePanel(app,'chat')}/>
    </header>
    {browsing ? <HistoryList app={app}/> : <>
      {pin && <div className="pinned">
        <button className="action" title={pin} onClick={e => app.run(() => app.open(pin,e.metaKey || e.ctrlKey))}>
          <Pin/><span className="ellipsis">{title(pin)}</span>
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
