import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, RefreshCw, Settings, TriangleAlert, X } from 'lucide-react'
import { defaultChoice, supportsChoice, type AgentModel, type ModelChoice } from '../shared/models.ts'
import { AgentError, Connect } from './assignment.tsx'
import type { SpaceWindow } from './window.ts'
import './model-picker.css'

type Props = {app:SpaceWindow,chat?:boolean}
const effortLabel = (value:string) => value === 'xhigh' ? 'Extra high' : value[0].toUpperCase()+value.slice(1)
const modelName = (models:AgentModel[],id:string) => models.find(m => m.model === id)?.displayName ?? id

function Pair({app,choice,change}:{
  app:SpaceWindow,choice?:ModelChoice,change:(choice:ModelChoice)=>void
}) {
  const {agent} = app
  const models = agent.state.models ?? []
  const current = models.find(m => m.model === choice?.model)
  const supported = choice && supportsChoice(models,choice)
  const unavailable = agent.state.connected && choice && !supported
  const disabled = !app.link.connected || !agent.state.connected || !models.length
  // Keep the keyboard focus on the active select while its save is in flight.
  const busy = agent.busy || app.busy
  return <>
    <div className="model-pair">
      <label>Model
        <select value={choice?.model ?? ''} disabled={disabled} aria-disabled={disabled || busy}
          title={choice && modelName(models,choice.model)} onChange={event => {
            const next = models.find(m => m.model === event.target.value)
            if (next && !busy) change({model:next.model,effort:next.defaultEffort})
          }}>
          {!current && <option disabled value={choice?.model ?? ''}>
            {choice?.model ?? (models.length ? 'Choose model' : 'Codex default')}
          </option>}
          {models.map(m => <option key={m.model} value={m.model}>{m.displayName}</option>)}
        </select>
      </label>
      <label>Reasoning
        <select value={choice?.effort ?? ''} disabled={disabled || !current} aria-disabled={disabled || !current || busy}
          onChange={event => {
            if (current && !busy) change({model:current.model,effort:event.target.value})
          }}>
          {!supported && <option disabled value={choice?.effort ?? ''}>{choice ? effortLabel(choice.effort) : 'Default'}</option>}
          {current?.efforts.map(e => <option key={e} value={e}>{effortLabel(e)}</option>)}
        </select>
      </label>
    </div>
    {unavailable && <p role="alert">{current ? 'Reasoning level' : 'Model'} unavailable. Choose a replacement.</p>}
  </>
}

function Preferences({app}:Props) {
  const {agent} = app
  const defaults = app.data.codex
  const recommended = defaultChoice(agent.state.models ?? [])
  return <>
    <label className="folder-toggle">
      <input type="checkbox" checked={app.space} onChange={e => { app.space = e.target.checked; app.changed() }}/>
      Show .space folder
    </label>
    {defaults?.error && <p role="alert">{defaults.error}</p>}
    {(['chat','overlay'] as const).map(scope => {
      const title = scope === 'chat' ? 'Chat' : 'Search Space'
      const invalid = defaults?.error && (!defaults.invalidScope || defaults.invalidScope === scope)
      function save(choice:ModelChoice|null) {
        if (!defaults || invalid) return
        void agent.run(async () => {
          try { await app.mutate('setModel',{scope,choice,base:defaults.base}) }
          finally { await app.link.refresh() }
        })
      }
      return <fieldset key={scope} disabled={!defaults || !!invalid}>
        <legend>{title}</legend>
        <Pair app={app} choice={defaults?.[scope] ?? recommended} change={save}/>
        {defaults?.[scope] && <button className="action" disabled={agent.busy || app.busy || !app.link.connected}
          onClick={() => save(null)}>Use Codex defaults</button>}
      </fieldset>
    })}
  </>
}

function PickerDialog({app,chat,anchor,close,choice,error}:Props & {
  anchor:HTMLButtonElement,close:()=>void,choice?:ModelChoice,error?:string
}) {
  const {agent} = app
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    const position = () => {
      const panel = anchor.closest('.panel')!.getBoundingClientRect()
      const box = anchor.closest(chat ? '.composer' : 'footer')!.getBoundingClientRect()
      const bottom = Math.min(innerHeight / 3,innerHeight - box.top + 6)
      const left = chat ? panel.right - node.offsetWidth - 14 : panel.left + 10
      node.style.left = Math.max(8,Math.min(innerWidth-node.offsetWidth-8,left))+'px'
      node.style.bottom = bottom+'px'
      node.style.maxHeight = innerHeight-bottom-8+'px'
    }
    position()
    node.querySelector<HTMLElement>('input, select:enabled')?.focus({preventScroll:true})
    window.addEventListener('resize',position)
    return () => window.removeEventListener('resize',position)
  },[anchor,chat])
  const title = chat ? 'This chat' : 'Settings'
  const {connected} = agent.state
  return <dialog ref={dialog} className="model-dialog" aria-label={title} aria-busy={agent.busy}
    onClose={() => {close();anchor.focus()}} onClick={e => {
      if (e.target !== e.currentTarget) return
      const {top,right,bottom,left} = e.currentTarget.getBoundingClientRect()
      if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom) e.currentTarget.close()
    }}>
    <header>
      <h2>{title}</h2>
      {connected && <button className="square" aria-label="Refresh models" title="Refresh models"
        disabled={!app.link.connected || agent.busy} onClick={() => agent.run(() => agent.request({action:'connect'}))}>
        <RefreshCw/>
      </button>}
      <button className="square" aria-label="Close" title="Close" onClick={() => dialog.current!.close()}><X/></button>
    </header>
    {chat ? <>
      {error && <p role="alert">{error}</p>}
      <Pair app={app} choice={choice} change={next => void agent.run(() => agent.chatModel(next))}/>
      {agent.codex || agent.current?.codexError
        ? <button className="action" disabled={!app.link.connected || agent.busy}
            onClick={() => agent.run(() => agent.chatModel(null))}>Use Chat defaults</button>
        : <small>Using Chat defaults</small>}
    </> : <Preferences app={app}/>}
    <AgentError app={app}/>
    {!connected && <Connect app={app}/>}
  </dialog>
}

export function ModelPicker({app,chat}:Props) {
  const {agent} = app
  const [anchor,setAnchor] = useState<HTMLButtonElement>()
  const models = agent.state.models ?? []
  const defaults = app.data.codex
  const error = chat ? agent.current?.codexError ?? (agent.codex || defaults?.invalidScope === 'overlay' ? undefined : defaults?.error) : undefined
  const choice = chat && !error ? agent.codex ?? app.data.codex?.chat ?? defaultChoice(models) : undefined
  const name = choice ? modelName(models,choice.model) : error || models.length ? 'Choose model' : 'Codex default'
  const level = choice && effortLabel(choice.effort)
  const label = name + (level ? ' · '+level : '')
  const unavailable = error || choice && !supportsChoice(models,choice)
  return <>
    <button className={chat ? 'chat-model' : 'square'} aria-expanded={!!anchor} aria-haspopup="dialog"
      title={chat ? label + (agent.codex ? ' · This chat' : ' · Using Chat defaults') : 'Settings'}
      aria-label={chat ? 'Model and reasoning · '+label+(unavailable ? ' · Unavailable' : '') : 'Settings'}
      onClick={e => setAnchor(e.currentTarget)}>
      {chat ? <>
        {unavailable && <TriangleAlert/>}
        <span className="ellipsis">{name}</span>{level && <span>· {level}</span>}<ChevronDown/>
      </> : <Settings/>}
    </button>
    {anchor && createPortal(<PickerDialog app={app} chat={chat} anchor={anchor} close={() => setAnchor(undefined)}
      choice={choice} error={error}/>,document.body)}
  </>
}
