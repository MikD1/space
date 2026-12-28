import {useLayoutEffect, useRef, useState} from 'react'
import {defaultKeymap} from '@codemirror/commands'
import {Transaction} from '@codemirror/state'
import {EditorView, keymap, lineNumbers} from '@codemirror/view'
import {csvLimit, joinCsvText} from '../shared/csv.ts'
import {offsets} from './editor.tsx'
import type {Draft, Page, SpaceWindow} from './window.ts'
import './file-preview.css'

const positions = new WeakMap<Page,ReturnType<EditorView['scrollSnapshot']>>()

export function CsvSource({app,page,draft,error}:{
  app:SpaceWindow,page:Page,draft:Draft,error?:Error & {offset?:number}
}) {
  const host = useRef<HTMLDivElement>(null)
  const sync = useRef(()=>{})
  const locate = useRef<(offset:number)=>void>(()=>{})
  const [failure,setFailure] = useState('')
  useLayoutEffect(() => {
    let source = offsets(draft.text)
    let group = {}, last = 0
    let reset = false
    const view = new EditorView({
      parent:host.current!,
      doc:source.text,
      scrollTo:positions.get(page),
      extensions:[
        lineNumbers(),keymap.of(defaultKeymap),
        EditorView.contentAttributes.of({'aria-label':'CSV text',spellcheck:'false',autocapitalize:'off'}),
        EditorView.updateListener.of(update => {
          if (!update.docChanged || update.transactions.some(t => t.isUserEvent('sync'))) return
          if (app.page !== page || app.draft !== draft || source.text !== draft.text || reset) return
          const parts:string[] = []
          let cursor = 0
          update.changes.iterChanges((from,to,_a,_b,inserted) => {
            parts.push(source.text.slice(cursor,source.source(from)),inserted.sliceString(0,undefined,source.newline))
            cursor = source.source(to)
          })
          parts.push(source.text.slice(cursor))
          const text = joinCsvText(parts)
          if (text.includes('\0') || !text.isWellFormed() || new TextEncoder().encode(text).length > csvLimit) {
            reset = true
            setFailure('Edit rejected. Use valid text without NUL characters up to 1 MiB.')
            queueMicrotask(() => { if (view.dom.isConnected) sync.current() })
            return
          }
          setFailure('')
          source = offsets(text)
          const now = performance.now()
          if (now-last > 900) group = {}
          last = now
          app.edit(text,group)
        })
      ]
    })
    sync.current = () => {
      if (!reset && source.text === draft.text) return
      reset = false
      source = offsets(draft.text)
      group = {}
      view.dispatch({
        changes:{from:0,to:view.state.doc.length,insert:source.text},
        selection:{anchor:Math.min(view.state.selection.main.head,source.editor(source.text.length))},
        annotations:Transaction.userEvent.of('sync')
      })
    }
    locate.current = offset => {
      view.focus()
      view.dispatch({selection:{anchor:source.editor(offset)},scrollIntoView:true})
    }
    // A background update can make the table invalid while the user is
    // typing in Files or Chat. Never redirect that input to the CSV.
    if (document.activeElement === document.body || document.activeElement?.closest('main .tools')) view.focus()
    return () => {
      positions.set(page,view.scrollSnapshot())
      view.destroy()
    }
  },[app,page,draft])
  useLayoutEffect(() => sync.current())
  return <>
    {(failure || error) && <div role="alert" className="banner csv-warning">
      <span>{failure || error?.message}</span>
      {!failure && error?.offset !== undefined &&
        <button onClick={() => locate.current(error.offset!)}>Go to error</button>}
    </div>}
    <div className="file-text csv-source" ref={host}/>
  </>
}
