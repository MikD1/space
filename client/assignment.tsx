import { useEffect, useState } from 'react'
import { Check, ChevronDown, LoaderCircle, MessageSquareText, Square, Undo2, X } from 'lucide-react'
import type { Job } from '../shared/agent.ts'
import type { Row } from '../shared/model.ts'
import { pending } from './agent.ts'
import { Markdown } from './editor.tsx'
import { Icon } from './files.tsx'
import { ChangeLine, GroupButtons } from './history.tsx'
import type { SpaceWindow } from './window.ts'

type Props = {app:SpaceWindow}
export function Explanation() {
  return <p className="disclosure">Codex and its subagents can read your workspace.
    The model receives your request, conversation context, workspace instructions, skill summaries,
    tool results and images it views. Searches can send queries to the public web.
    If configured, Codex can read GitHub repositories from any workspace. GitHub receives the requests.
    Attachment hosts can see download requests and the IP address of the Space server.
    Codex can edit and delete files without confirmation. You can review and undo changes in Change history.
    Codex can permanently delete processed files from Incoming only when you ask or a workspace skill
    calls for cleanup. You cannot undo this cleanup.</p>
}

export function Connect({app}:Props) {
  const agent = app.agent
  return <section className="connect">
    <Explanation/>
    <button className="primary" disabled={!app.link.connected || agent.busy}
      onClick={() => void agent.run(() => agent.request({action:'connect'}))}>Connect Codex</button>
  </section>
}

export function AgentError({app}:Props) {
  const {error,state} = app.agent
  const message = error || state.error
  return message ? <div role="alert" className="banner">{message}</div> : null
}

export function Progress({app,job,questionShown=false,statusShown=false}:Props & {
  job:Job,questionShown?:boolean,statusShown?:boolean
}) {
  const {id,attempt,question,questionId,status,partial} = job
  const agent = app.agent
  const text = questionId && agent.answers.get(questionId) || ''
  const disabled = !app.link.connected || agent.busy
  return <div className="progress">
    {partial && <Markdown text={partial} app={app} showImages/>}
    {status !== 'done' && <>
      {!statusShown && <div role="status">
        {job.conversation && status === 'running' && <LoaderCircle/>}
        {job.progress || status}
      </div>}
      {status === 'waiting' && question && questionId && <form key={questionId} onSubmit={e => {
        e.preventDefault()
        if (text.trim()) void agent.run(async () => {
          await agent.request({action:'answer',id,attempt,questionId,text})
          agent.answers.delete(questionId)
        })
      }}>
        {!questionShown && <Markdown text={question} app={app}/>}
        <input aria-label="Your answer" value={text} placeholder="Your answer" onChange={e => {
          agent.answers.set(questionId,e.target.value)
          app.changed()
        }}/>
        <button className="action" disabled={disabled || !text.trim()}>Answer</button>
      </form>}
      {pending(job)
        ? <button className="action" disabled={disabled}
            onClick={() => agent.run(() => agent.request({action:'stop',id,attempt}))}><Square/>Stop Codex</button>
        : <button className="action" disabled={disabled || !agent.state.connected || !!(job.conversation && agent.active)}
            onClick={() => agent.run(() => agent.request({action:'retry',id,attempt}))}>Retry</button>}
      {!job.conversation && status === 'failed' && <button onClick={() => {
        agent.overlayJob = undefined
        agent.rememberOverlay()
        app.changed()
      }}>Dismiss</button>}
    </>}
  </div>
}

function ChangeSummary({rows}:{rows:Row[]}) {
  const undone = rows.filter(r => r.state === 'Undone').length
  const kept = rows.filter(r => r.state === 'Kept').length
  const reversed = kept + undone === rows.length
  const moves = rows.filter(r => r.action === 'move').length
  const edits = rows.length - moves
  const counts = undone || kept
    ? [undone && undone+' undone',kept && kept+' kept']
    : [moves && moves+(moves === 1 ? ' move' : ' moves'),edits && edits+(edits === 1 ? ' edit' : ' edits')]
  return <header>
    <span className={reversed ? 'reversed' : ''}>{reversed ? <Undo2/> : <Check/>}</span>
    <div><h3>{rows.length} changes</h3>{counts.filter(Boolean).join(' · ')}</div>
  </header>
}

export function Card({app,job,rows}:Props & {job:Job,rows:Row[]}) {
  const [show,expand] = useState<boolean>()
  const [details,set] = useState<Record<string,boolean>>({})
  if (!rows.length) return null
  const multi = rows.length > 1
  const open = !multi || (show ?? !!job.unsolicited.length)
  return <section aria-label="Codex changes" className="change-card">
    {multi && <>
      <ChangeSummary rows={rows}/>
      <div className="card-controls">
        <button className="action" aria-expanded={open} onClick={() => expand(!open)}>
          <ChevronDown/>{open ? 'Hide changes' : 'View changes'}</button>
        <GroupButtons app={app} rows={rows}/>
      </div>
    </>}
    {open && rows.map(row => {
      const shown = details[row.id] ?? job.unsolicited.includes(row.id)
      return <ChangeLine key={row.id} app={app} row={row} open={shown} card
        toggle={() => set({...details,[row.id]:!shown})}/>
    })}
  </section>
}

// Keep read receipts local to the browser. The service and Git carry the
// actual changes, so even a new browser can review previously unseen edits.
const acknowledged = new Set<string>()
function seen(row:Row) {
  if (acknowledged.has(row.id)) return true
  try { return !!localStorage.getItem('space:seen:'+row.id) } catch { return false }
}
function acknowledge(rows:Row[]) {
  for (const row of rows) {
    if (acknowledged.has(row.id)) continue
    acknowledged.add(row.id)
    try { localStorage.setItem('space:seen:'+row.id,'1') } catch { /* Private browsing. */ }
  }
}

function Notification({app,job,rows}:Props & {job:Job,rows:Row[]}) {
  const {conversation,id} = job
  return <div className="receipt" role="status">
    <header>
      {conversation ? <button className="action" onClick={() => {
        acknowledge(rows)
        app.agent.show(conversation,{assignment:id})
      }}><MessageSquareText/>Open in Chat</button> : <strong>Codex</strong>}
      <Icon label="Dismiss changes" icon={X} click={() => {
        acknowledge(rows)
        app.changed()
      }}/>
    </header>
    <Card app={app} job={job} rows={rows}/>
  </div>
}

export function Notifications({app}:Props) {
  const {agent} = app
  const visible = app.chat && !agent.browsing && !app.overlay ? agent.id : undefined
  const groups = new Map<string,Row[]>()
  for (const row of app.data.history) {
    if (!row.assignment) continue
    if (!groups.has(row.assignment)) groups.set(row.assignment,[])
    groups.get(row.assignment)!.push(row)
  }
  useEffect(() => {
    if (!visible) return
    const read = () => {
      if (document.hidden) return
      for (const job of agent.chats) if (job.conversation === visible) acknowledge(groups.get(job.id) ?? [])
    }
    read()
    document.addEventListener('visibilitychange',read)
    return () => document.removeEventListener('visibilitychange',read)
  },[visible,agent.state,app.data])
  return <div className="receipts">
    {agent.state.jobs.map(job => {
      if (job.conversation && job.conversation === visible) return null
      const rows = groups.get(job.id)
      if (!rows?.some(row => !seen(row))) return null
      return <Notification key={job.id} app={app} job={job} rows={rows}/>
    })}
  </div>
}
