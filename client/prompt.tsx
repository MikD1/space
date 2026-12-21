import { useState, type KeyboardEvent, type RefObject } from 'react'
import { FileText, Quote, X } from 'lucide-react'
import type { Prompt } from './agent.ts'
import { notePath, title, type SpaceWindow } from './window.ts'
import { Icon } from './files.tsx'

export function Quotation({app,prompt}:{app:SpaceWindow,prompt:Prompt}) {
  const {quote} = prompt
  if (!quote) return null
  return <div className="quotation">
    <div><small><Quote/>{quote.path}</small><div>{quote.text}</div></div>
    <Icon label="Remove quotation" icon={X} click={() => {
      delete prompt.quote
      app.changed()
    }}/>
  </div>
}

type Input = HTMLTextAreaElement | HTMLInputElement
export function useMentions(app:SpaceWindow,prompt:Prompt,input:RefObject<Input|null>,write:(value:string)=>void) {
  const [mention,set] = useState<{start:number,end:number,term:string,index:number}>()
  function change(field:Input) {
    const {value,selectionStart} = field
    const end = selectionStart ?? value.length
    const start = value.lastIndexOf('@',end-1)
    const term = value.slice(start+1,end).toLowerCase()
    const active = start >= 0 && (!start || /\s/.test(value[start-1])) &&
      !/[\r\n]/.test(term) && !term.endsWith(' ')
    set(active ? {start,end,term,index:0} : undefined)
    prompt.mentions?.forEach((_,label) => {
      if (!value.includes(label)) prompt.mentions!.delete(label)
    })
    write(value)
  }
  const notes = mention ? app.data.tree.filter(f => !f.dir && notePath(f.path)) : []
  const matches = mention ? notes.filter(n => n.path.slice(0,-3).toLowerCase().includes(mention.term)).slice(0,12) : []
  const index = mention && matches[mention.index] ? mention.index : 0

  function insert(path:string) {
    const field = input.current
    if (!field || !mention) return
    const name = title(path)
    const duplicate = notes.some(n => n.path !== path && title(n.path).toLowerCase() === name.toLowerCase())
    const label = '@' + (duplicate ? path.slice(0,-3) : name)
    const {start,end} = mention
    const next = field.value.slice(0,start) + label + ' ' + field.value.slice(end)
    const caret = start + label.length + 1
    prompt.mentions ??= new Map()
    prompt.mentions.set(label,path)
    set(undefined)
    write(next)
    field.focus()
    requestAnimationFrame(() => field.setSelectionRange(caret,caret))
  }
  function key(e:KeyboardEvent) {
    if (!mention || !matches.length || !['ArrowUp','ArrowDown','Enter','Tab','Escape'].includes(e.key)) return false
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Escape') set(undefined)
    else if (e.key === 'Enter' || e.key === 'Tab') insert(matches[index].path)
    else {
      const next = (index + (e.key === 'ArrowUp' ? -1 : 1) + matches.length) % matches.length
      set({...mention,index:next})
    }
    return true
  }
  const list = matches.length > 0 && <div role="listbox" aria-label="Mention a note" className="mentions">
    {matches.map(({path},i) => <button key={path} role="option" aria-selected={i === index}
      ref={el => { if (i===index) el?.scrollIntoView({block:'nearest'}) }}
      onMouseDown={e => e.preventDefault()} tabIndex={-1} onClick={() => insert(path)} title={path}>
      <FileText/><span className="ellipsis">{path.slice(0,-3)}</span>
    </button>)}
  </div>
  return {list,key,change,clear:() => set(undefined)}
}
