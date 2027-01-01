import { Fragment, createElement, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Calendar, Check, X } from 'lucide-react'
import { EditorState, Prec, Transaction } from '@codemirror/state'
import { EditorView, keymap, placeholder } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { autocompletion, type CompletionContext, type Completion } from '@codemirror/autocomplete'
import { Diagram } from './diagram.tsx'
import { fillPreview } from './preview.ts'
import { readBytes } from '../sdk/files.ts'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language'
import type { Nodes } from 'mdast'
import { personalGuidance } from '../shared/agent.ts'
import { pdfPath } from '../shared/api.ts'
import { incoming } from '../shared/incoming.ts'
import type { Entry } from '../shared/model.ts'
import {
  addDays, destination, firstHeading, localDate, parseMarkdown, patch,
  type Task, type TaskEdit
} from '../shared/markdown.ts'
import { join, notePath, viewPath, parent, title, type Draft, type Page, type SpaceWindow } from './window.ts'
import './editor.css'

type Props = {app: SpaceWindow, page: Page, draft: Draft}
const imageType = /\.(png|jpe?g|gif|webp|avif|bmp)$/i
const dragType = 'application/x-space-path'

const accepted = new WeakMap<Draft, {saved: string, heading: ReturnType<typeof firstHeading>}>()

export function pendingHeading(draft: Draft, tree: Entry[]) {
  const {saved, text, path} = draft
  if (saved === text || !notePath(path) || personalGuidance(path)) return
  if (accepted.get(draft)?.saved !== saved) accepted.set(draft, {saved, heading: firstHeading(saved)})
  const before = accepted.get(draft)!.heading
  if (!before || before.text !== title(path)) return
  if (text.startsWith(saved.slice(0, before.lineTo)) && !/[^\r\n]/.test(text[before.lineTo] ?? '')) return
  const after = firstHeading(text)
  if (!after || after.text === before.text) return
  const name = after.text
  const next = join(parent(path), name + '.md')
  let error = ''
  if (!name.trim()) error = 'Enter a name for this note.'
  else if (/^\.|[\\/:*?"<>|\x00-\x1f]/.test(name)) error = 'A name cannot begin with a dot or contain \\ / : * ? " < > |.'
  else if (!notePath(next)) error = 'The .view.md extension is reserved for views.'
  else if (tree.some(entry => entry.path !== path && entry.path.toLowerCase() === next.toLowerCase())) {
    error = 'That name is already in use.'
  }
  const restored = patch(text, [{from: after.lineFrom, to: after.lineTo, insert: saved.slice(before.lineFrom, before.lineTo)}])
  return {restored, error, after}
}

// CodeMirror counts one character per line break. Only translate edited ranges,
// so a mixed LF/CRLF file keeps the original endings on all untouched lines.
export function offsets(text: string) {
  const crlf = Array.from(text.matchAll(/\r\n/g), match => match.index)
  const newline = /\r\n?|\n/.exec(text)?.[0] ?? '\n'
  return {
    text, newline,
    source(position: number) {
      for (const index of crlf) {
        if (index >= position) break
        position++
      }
      return position
    },
    editor(position: number) {
      position = Math.min(text.length, position)
      return position - crlf.filter(index => index < position).length
    }
  }
}

function suggest(app: SpaceWindow, context: CompletionContext) {
  const match = context.matchBefore(/\[\[(?:(?!\[\[|\]\])[^\r\n])*$/)
  if (!match) return null
  const query = match.text.slice(2).toLowerCase()
  const options = app.data.tree.filter(entry => !entry.dir && notePath(entry.path)
    && entry.path.slice(0, -3).toLowerCase().includes(query))
    .map(entry => ({
      entry, label: title(entry.path), detail: parent(entry.path) || '/',
      apply: destination({kind: 'wiki'}, '', entry.path) + ']]'
    }))
  const trailing = context.state.sliceDoc(context.pos, context.pos + 2).match(/^\]{0,2}/)![0]
  return {from: match.from + 2, to: context.pos + trailing.length, options, filter: false}
}

function base64(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error)
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.readAsDataURL(file)
  })
}

function insertImage(app: SpaceWindow, view: EditorView, event: ClipboardEvent | DragEvent) {
  const data = 'clipboardData' in event ? event.clipboardData : event.dataTransfer
  if (!data) return false
  const path = data.getData(dragType)
  const file = [...data.files].find(item => imageType.test(item.name))
  if (!path && !file && !data.files.length) return false
  const page = app.page!
  if ('clientX' in event) {
    const anchor = view.posAtCoords({x: event.clientX, y: event.clientY}, false)
    view.dispatch({selection: {anchor}})
  }
  app.run(async () => {
    let target = path
    if (path) {
      if (incoming(path) || !imageType.test(path) || !app.data.tree.some(e => !e.dir && e.path === path))
        throw Error('Drop a saved image from Files.')
    } else {
      if (!file) throw Error('Choose a PNG, JPEG, GIF, WebP, AVIF or BMP image.')
      const extension = file.name.match(imageType)![0]
      const stem = file.name.slice(0, -extension.length).replace(/[\\/:*?"<>|]/g, '-').replace(/^\.+/, '') || 'image'
      const desired = '.space/attachments/' + localDate().slice(0, 7) + '/' + stem + extension
      const result = await app.mutate('pasteImage', {path: desired, base64: await base64(file), onConflict: 'rename'})
      if (!result?.change.paths[0]) throw Error('Could not determine where the image was saved.')
      target = result.change.paths[0]
    }
    if (page !== app.page || !view.dom.isConnected) {
      const hint = target.startsWith('.space/') ? ' Enable “Show .space folder” in Settings.' : ''
      throw Error('Reopen the note.' + hint + ' Drag ' + target + ' from Files into the note.')
    }
    const alt = target.split('/').at(-1)!.replace(imageType, '').replace(/[\[\]\\]/g, '\\$&')
    const url = destination({kind: 'image'}, page.path, target)
    view.dispatch(view.state.replaceSelection('![' + alt + '](' + url + ')'))
    view.focus()
    await app.save()
  })
  return true
}

function Source({app, page, draft}: Props) {
  const host = useRef<HTMLDivElement>(null)
  const sync = useRef<() => void>(() => {})

  useLayoutEffect(() => {
    let buffer = offsets(draft.text)
    const [anchor, head] = page.selection ?? [0, 0]
    const flush = () => {
      if (app.page === page && draft.text !== draft.saved) app.run(() => app.save())
    }
    const blocked = () => Boolean(draft.headingPending && pendingHeading(draft, app.data.tree)?.error)
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: draft.text,
        selection: {anchor: buffer.editor(anchor), head: buffer.editor(head)},
        extensions: [
          EditorView.contentAttributes.of({'aria-label': 'Markdown', spellcheck: 'false', autocapitalize: 'off'}),
          EditorView.lineWrapping, placeholder('Start writing…'), history(),
          markdown({base: markdownLanguage, completeHTMLTags: false, pasteURLAsLink: false}),
          syntaxHighlighting(defaultHighlightStyle),
          autocompletion({
            override: [context => suggest(app, context)], activateOnTypingDelay: 50, icons: false,
            addToOptions: [{position: 90, render(option: Completion & {entry?: Entry}) {
              if (!option.entry) return null
              const preview = document.createElement('span')
              preview.className = 'note-preview'
              preview.setAttribute('aria-hidden', 'true')
              fillPreview(app, option.entry, preview)
              return preview
            }}]
          }),
          Prec.highest(EditorView.domEventHandlers({
            paste: (event, view) => insertImage(app, view, event),
            drop: (event, view) => insertImage(app, view, event),
            dragover(event) {
              if (event.dataTransfer?.types.some(type => type === dragType || type === 'Files')) {
                event.dataTransfer.dropEffect = 'copy'
                return true
              }
              return false
            },
            blur() {
              // Clicking Retry or Compare must not launch a second write.
              if (!draft.failure && draft.conflict === undefined) flush()
            },
            beforeinput(event) {
              return /^(insertLineBreak|insertParagraph)$/.test(event.inputType) && blocked()
            },
            keydown(event) {
              if (event.isComposing || !draft.headingPending) return false
              if (event.key === 'Enter' || event.key === 'Tab') return blocked()
              if (event.key !== 'Escape') return false
              const pending = pendingHeading(draft, app.data.tree)
              if (!pending) return false
              event.stopPropagation()
              draft.headingPending = false
              app.edit(pending.restored)
              return true
            }
          })),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          EditorView.updateListener.of(update => {
            if ((!update.docChanged && !update.selectionSet) || app.page !== page) return
            const external = update.transactions.some(t => t.isUserEvent('sync'))
            if (update.docChanged && !external) {
              const edits: {from: number, to: number, insert: string}[] = []
              update.changes.iterChanges((from, to, _a, _b, inserted) => edits.push({
                from: buffer.source(from), to: buffer.source(to), insert: inserted.sliceString(0, undefined, buffer.newline)
              }))
              buffer = offsets(patch(buffer.text, edits))
              draft.text = buffer.text
            }
            const {anchor, head} = update.state.selection.main
            const caret = buffer.source(head)
            page.selection = [buffer.source(anchor), caret]
            if (external) return
            if (app.chat && !app.agent.browsing && !update.docChanged) app.agent.quote(app.agent.draft)
            const heading = pendingHeading(draft, app.data.tree)
            draft.headingPending = !!heading && (update.view.composing ||
              caret >= heading.after.lineFrom && caret <= heading.after.lineTo)
            if (update.docChanged) app.edit(buffer.text)
            else app.changed()
            if (heading && !draft.headingPending) flush()
          })
        ]
      })
    })
    view.scrollDOM.scrollTop = page.scroll
    view.scrollDOM.addEventListener('scroll', () => { page.scroll = view.scrollDOM.scrollTop })
    view.focus()
    if (page.selection && !page.scroll) view.dispatch({scrollIntoView: true})
    sync.current = () => {
      if (draft.text !== buffer.text) {
        const previous = view.state.doc.toString()
        buffer = offsets(draft.text)
        const next = draft.text.replace(/\r\n?/g, '\n')
        let from = 0, tail = 0
        while (from < previous.length && previous[from] === next[from]) from++
        while (tail < Math.min(previous.length, next.length) - from &&
          previous.at(-1 - tail) === next.at(-1 - tail)) tail++
        view.dispatch({
          changes: {from, to: previous.length - tail, insert: next.slice(from, next.length - tail)},
          annotations: [Transaction.userEvent.of('sync'), Transaction.addToHistory.of(false)]
        })
      }
      view.contentDOM.setAttribute('aria-invalid', String(blocked()))
    }
    return () => view.destroy()
  }, [app, page, draft])
  useLayoutEffect(() => sync.current())
  const error = draft.headingPending && pendingHeading(draft, app.data.tree)?.error
  return <>
    {error && <div role="alert" className="banner">{error} Press Escape to restore the previous heading.</div>}
    <div className="source" ref={host}/>
  </>
}

function Image({app, file, alt}: {app: SpaceWindow, file: Entry, alt: string}) {
  const [src, setSrc] = useState('')
  const {path, rev} = file
  useEffect(() => {
    const controller = new AbortController()
    const {signal} = controller
    const format = path.match(imageType)![1].toLowerCase().replace(/^jpg$/, 'jpeg')
    readBytes((action,args) => app.link.call(action,args),{path,rev},signal,32*1024*1024).then(async ({bytes}) => {
      const data = await base64(new Blob([bytes]))
      if (!signal.aborted) setSrc('data:image/' + format + ';base64,' + data)
    }).catch(() => { if (!signal.aborted) setSrc('') })
    return () => controller.abort()
  }, [app, path, rev, app.link.connected])
  return src ? <img src={src} alt={alt}/> : <span>{alt || path}</span>
}

export function useLocalDay() {
  const [day, setDay] = useState(localDate)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const update = () => {
      clearTimeout(timer)
      const now = new Date()
      setDay(localDate(now))
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      timer = setTimeout(update, midnight.getTime() - now.getTime() + 20)
    }
    update()
    document.addEventListener('visibilitychange', update)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', update) }
  }, [])
  return day
}

export function dateLabel(date: string, today = localDate()) {
  if (date === today) return 'Today'
  if (date === addDays(today)) return 'Tomorrow'
  return shortDate(date, today)
}

function shortDate(date: string, today: string) {
  return new Date(date + 'T12:00:00').toLocaleDateString('en-US', {
    day: 'numeric', month: 'short', year: date.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric'
  })
}

function PostponeIcon() {
  return <svg className="lucide" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeLinecap="round" strokeLinejoin="round">
    <path d="M13 5h4a3 3 0 0 1 3 3v2M12 21H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3h7M8 3v4m7-4v4M3 10h15m-5 7h9m-4-4 4 4-4 4"/>
  </svg>
}

function DateControls({task, change}: {
  task: Pick<Task, 'due' | 'done'>, change: (edit: TaskEdit) => void
}) {
  const [anchor, setAnchor] = useState<HTMLButtonElement>()
  const dialog = useRef<HTMLDialogElement>(null)
  const {due, done} = task
  const today = localDate()
  useLayoutEffect(() => {
    if (!anchor) return
    const picker = dialog.current!
    const place = () => {
      const {top, left, bottom} = anchor.getBoundingClientRect()
      const y = bottom + 7 + picker.offsetHeight <= innerHeight ? bottom + 7 : top - picker.offsetHeight - 7
      picker.style.left = Math.max(6, Math.min(left, innerWidth - picker.offsetWidth - 6)) + 'px'
      picker.style.top = Math.max(6, y) + 'px'
    }
    picker.showModal()
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [anchor])

  function close() {
    dialog.current!.close()
    setAnchor(undefined)
  }
  function apply(due: string | null) {
    close()
    change({due})
  }
  const status = !due ? 'empty-date' : due < today ? 'late' : due === today ? 'today' : ''
  return <div className="calendar">
    <button className={'calendar-day ' + status} aria-haspopup="dialog" aria-expanded={!!anchor}
      title={due ?? 'Set due date'} aria-label={due ? 'Change due date' : 'Set due date'}
      onClick={e => setAnchor(e.currentTarget)}>
      <Calendar/><span>{due ? dateLabel(due, today) : 'Due date'}</span>
    </button>
    {!done && due && <button className="square postpone" title="Postpone one day" aria-label="Postpone one day"
      onClick={() => change({postpone: true})}><PostponeIcon/></button>}
    {anchor && <dialog ref={dialog} aria-label="Set due date" onCancel={close} onClick={e => {
      if (e.target === e.currentTarget) close()
    }}>
      <form onSubmit={e => {
        e.preventDefault()
        apply(String(new FormData(e.currentTarget).get('date')))
      }}>
        {[today,addDays(today)].map((date, index) =>
          <button key={date} type="button" aria-pressed={due === date} onClick={() => apply(date)}>
            {index ? <PostponeIcon/> : <Calendar/>}{index ? 'Tomorrow' : 'Today'}
            <span aria-hidden="true">{shortDate(date,today)}</span>
          </button>
        )}
        {due && <button type="button" onClick={() => apply(null)}><X/>Remove date</button>}
        <footer>
          <input required type="date" name="date" aria-label="Due date" key={due} defaultValue={due ?? today}
            min="0001-01-01" max="9999-12-31"/>
          <button type="submit" className="square" aria-label="Apply date" title="Apply date"><Check/></button>
        </footer>
        <button type="button" onClick={close}>Cancel</button>
      </form>
    </dialog>}
  </div>
}

function point(node: Node | null, offset: number, container: HTMLElement) {
  const span = node?.parentElement?.closest<HTMLElement>('[data-from]')
  if (!span || !container.contains(span) || node?.nodeType !== Node.TEXT_NODE) return
  return Number(span.dataset.from) + offset
}

// A diagram can push a passage off screen or leave the note too short for
// the saved scroll offset until layout finishes. Stop following on user input.
function positionReader(reader: HTMLElement, scroll: number, target?: HTMLElement | null) {
  if (!scroll && !target) return
  const place = () => {
    if (scroll) reader.scrollTop = scroll
    else target?.scrollIntoView({block: 'center'})
  }
  place()
  const pending = () => reader.querySelector('.diagram[aria-busy="true"]')
  if (!pending()) return
  const listeners = new AbortController()
  const observer = new MutationObserver(() => {
    place()
    if (!pending()) stop()
  })
  const stop = () => {
    observer.disconnect()
    listeners.abort()
  }
  observer.observe(reader, {subtree: true, attributeFilter: ['aria-busy']})
  for (const type of ['pointerdown', 'keydown', 'wheel']) {
    reader.addEventListener(type, stop, {signal: listeners.signal, passive: true})
  }
  return stop
}

function Reader({app, draft, page}: Props) {
  useLocalDay()
  const {text, path} = draft
  const host = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    const element = host.current!
    if (page.focusReader) {
      page.focusReader = false
      element.focus({preventScroll:true})
    }
    if (!page.selection) return positionReader(element, page.scroll)
    const [start, end] = page.selection.toSorted((a, b) => a - b)
    // Ranges exclude their end. Scrolling to a neighbouring span can leave a
    // link at the end of a long paragraph outside the viewport.
    const spans = [...element.querySelectorAll<HTMLElement>('[data-from]')].filter(span => {
      const from = Number(span.dataset.from), to = from + span.textContent.length
      return start === end ? from <= start && start <= to : from < end && start < to
    })
    const task = element.querySelector<HTMLElement>('[data-task-from="' + start + '"]')
    task?.classList.add('source-hit')
    // A due date, image path or link destination may have no visible text
    // in the reader. A source hit must remain reachable in that case.
    const reveal = page.reveal
    page.reveal = undefined
    const revealSource = () => {
      page.edit = true
      page.scroll = 0
      app.changed()
    }
    if (!spans.length) {
      if (reveal === 'search' || (reveal === 'passage' && !task && start !== end)) return revealSource()
      return positionReader(element, page.scroll, task)
    }
    const first = spans[0], last = spans.at(-1)!
    if (start === end) return positionReader(element, page.scroll, first)
    const range = document.createRange()
    range.setStart(first.firstChild!, Math.max(0, start - Number(first.dataset.from)))
    range.setEnd(last.firstChild!, Math.min(last.textContent.length, end - Number(last.dataset.from)))
    if (reveal === 'search' && range.toString() !== text.slice(start,end)) return revealSource()
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    return positionReader(element, page.scroll, first)
  }, [page])

  function selected() {
    const selection = window.getSelection()
    if (!selection || !host.current?.contains(selection.anchorNode)) return
    const anchor = point(selection.anchorNode, selection.anchorOffset, host.current!)
    const head = point(selection.focusNode, selection.focusOffset, host.current!)
    if (anchor !== undefined && head !== undefined) {
      page.selection = [anchor, head]
      if (app.chat && !app.agent.browsing) app.agent.quote(app.agent.draft)
      app.changed()
    }
  }

  useEffect(() => {
    // Closing a dialog can collapse the DOM range without a user action.
    // Only pointer and keyboard events in the reader should clear it.
    const update = () => { if (!window.getSelection()?.isCollapsed) selected() }
    document.addEventListener('selectionchange',update)
    return () => document.removeEventListener('selectionchange',update)
  },[page])

  function change(task: Task, edit: TaskEdit) {
    if (app.page !== page || draft.text !== text || draft.text !== draft.saved) {
      app.error = 'Task changed. Refresh the note.'
      app.changed()
      return
    }
    app.changeTask(path, draft.rev, task.box, edit)
  }

  return <article className="note scroll" aria-label="Reading mode" ref={host} tabIndex={0}
    onScroll={e => { page.scroll = e.currentTarget.scrollTop }}
    onPointerUp={selected} onKeyUp={selected}>
    <Markdown app={app} text={text} path={path} rev={draft.rev} change={change}/>
  </article>
}

async function passage(app:SpaceWindow,path:string,suffix:string):Promise<[number,number] | undefined> {
  if (!suffix.startsWith('#')) return
  const {text} = await app.link.call<{text:string}>('read',{path})
  const name = decodeURIComponent(suffix.slice(1))
  const match = /^L([1-9]\d*)$/.exec(name)
  if (match) {
    const line = Array.from(text.matchAll(/^[^\n\r]*/gm))[Number(match[1])-1]
    if (line) return [line.index,line.index + line[0].length]
  }
  const heading = parseMarkdown(text,path).headings.find(h => h.text === name ||
    h.text.toLowerCase().replaceAll(' ','-') === name.toLowerCase())
  if (heading) return [heading.from,heading.to]
  throw Error('This passage is no longer available in ' + path + '.')
}

function pdfPage(suffix:string) {
  if (!suffix) return
  const match = /^#page=([1-9]\d*)$/.exec(suffix)
  const page = match ? Number(match[1]) : 0
  return Number.isSafeInteger(page) ? page : 0
}

const fileMaps = new WeakMap<Entry[],Map<string,Entry>>()
export function Markdown({app,text,path='',rev,change,hit,showImages}:{
  app:SpaceWindow,text:string,path?:string,rev?:string,change?:(task:Task,edit:TaskEdit)=>void,hit?:{from:number,to:number},showImages?:boolean
}) {
  const {root, definitions} = useMemo(() => parseMarkdown(text, path), [text, path])
  const {tree} = app.data
  if (!fileMaps.has(tree)) fileMaps.set(tree,new Map(tree.filter(f => !f.dir && !incoming(f.path)).map(f => [f.path,f])))
  const files = fileMaps.get(tree)!
  let matched = false
  function render(node: Nodes, task?: Task): ReactNode {
    const from = node.position!.start.offset!, to = node.position!.end.offset!
    function span(value: string, offset = from) {
      if (hit && hit.from >= offset && hit.to > hit.from && hit.to <= offset + value.length &&
          value.slice(hit.from-offset,hit.to-offset) === text.slice(hit.from,hit.to)) {
        matched = true
        return <>{value.slice(0,hit.from-offset)}<mark>{text.slice(hit.from,hit.to)}</mark>{value.slice(hit.to-offset)}</>
      }
      return value && (change ? <span data-from={offset}>{value}</span> : value)
    }
    function children() {
      if ('children' in node) return node.children.map((child, i) => <Fragment key={i}>{render(child, task)}</Fragment>)
    }
    switch (node.type) {
      case 'root': return children()
      case 'heading': return createElement('h' + node.depth, null, children())
      case 'paragraph': return <p>{children()}</p>
      case 'strong': return <strong>{children()}</strong>
      case 'emphasis': return <em>{children()}</em>
      case 'delete': return <del>{children()}</del>
      case 'blockquote': return <blockquote>{children()}</blockquote>
      case 'inlineCode': return <code>{span(node.value, from + /^`+/.exec(text.slice(from))![0].length)}</code>
      case 'code': {
        const offset = text.indexOf(node.value, from)
        const code = <pre><code>{span(node.value, offset < 0 ? from : offset)}</code></pre>
        return change && node.lang?.toLowerCase() === 'mermaid'
          ? <Diagram key={node.value} source={node.value}>{code}</Diagram>
          : code
      }
      case 'html': return span(node.value)
      case 'break': return <br/>
      case 'thematicBreak': return <hr/>
      case 'text': {
        let value = node.value
        if (task?.due && from < task.dateTo && to >= task.dateTo) {
          value = value.replace(/[ \t]?📅 \d{4}-\d{2}-\d{2}(?=[ \t]*(?:\r|\n|$))/u, '')
        }
        return span(value)
      }
      case 'list':
        return node.ordered ? <ol start={node.start ?? 1}>{children()}</ol> : <ul>{children()}</ul>
      case 'listItem': {
        const item = node.data?.task
        if (!item) return <li>{children()}</li>
        if (!change) return <li>{item.done ? '☑ ' : '☐ '}{children()}</li>
        return <li className="note-task">
          <div className="task-line" data-task-from={item.from}>
            <input type="checkbox" checked={item.done} aria-label={(item.done ? 'Reopen ' : 'Complete ') + item.text}
              onChange={() => change(item, {done: !item.done})}/>
            <div className="task-copy">{render(node.children[0], item)}</div>
            <DateControls key={JSON.stringify([path,rev,item.box])} task={item} change={edit => change(item, edit)}/>
          </div>
          {node.children.slice(1).map((child, i) => <Fragment key={i}>{render(child)}</Fragment>)}
        </li>
      }
      case 'image': case 'imageReference': case 'link': case 'linkReference': {
        const definition = 'identifier' in node ? definitions.get(node.identifier) : undefined
        const url = 'url' in node ? node.url : definition?.url ?? ''
        const target = node.data?.target ?? definition?.target
        const file = target && files.get(target.path)
        if ('alt' in node) {
          if (!(change || showImages) || !file || !imageType.test(file.path)) return <span>{node.alt || url}</span>
          return <Image key={file.rev} app={app} file={file} alt={node.alt ?? ''}/>
        }
        const label = node.data?.wiki ? span(url.split('/').at(-1)!, from + 3 + url.lastIndexOf('/')) : children()
        const chat = /^space:chat\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_-]+)$/.exec(url)
        if (chat && !node.data?.wiki) return <a href={url} onClick={e => {
          e.preventDefault()
          app.agent.show(chat[1],{message:chat[2]})
        }}>{label}</a>
        if (file && !viewPath(file.path)) {
          const suffix = target?.suffix ?? ''
          const pdf = pdfPath(file.path)
          return <a href="#" title={pdf ? file.path + suffix : file.path} onClick={e => {
            e.preventDefault()
            app.overlay = undefined
            app.run(async () => app.navigate({
              path:file.path, newTab:e.ctrlKey || e.metaKey,
              page:pdf ? pdfPage(suffix) : undefined,
              selection:notePath(file.path) ? await passage(app,file.path,suffix) : undefined
            }))
          }}>{label}</a>
        }
        if (!node.data?.wiki && /^(?:https?:\/\/|mailto:)/i.test(url)) {
          return <a href={url} target="_blank" rel="noopener noreferrer">{label}</a>
        }
        const reason = file ? 'Attachment: ' : target && !notePath(target.path) ? 'Missing file: ' : 'Missing note: '
        return <span className="unresolved" title={reason + (target?.path ?? url) + (target?.suffix ?? '')}>{label}</span>
      }
      case 'table': return <table><tbody>{children()}</tbody></table>
      case 'tableRow': return <tr>{children()}</tr>
      case 'tableCell': return <td>{children()}</td>
      case 'definition': return null
      default: return span(text.slice(from, to))
    }
  }
  const body = render(root)
  return <>{body}{hit && !matched && hit.to > hit.from && <pre>{text.slice(0,hit.from)}
    <mark>{text.slice(hit.from,hit.to)}</mark>{text.slice(hit.to)}</pre>}</>
}

export function Editor(props: Props) {
  return props.page.edit ? <Source key={props.page.id} {...props}/> : <Reader key={props.page.id} {...props}/>
}
