import {useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode} from 'react'
import {
  BetweenHorizontalEnd, BetweenHorizontalStart, BetweenVerticalEnd, BetweenVerticalStart,
  ChevronDown, Ellipsis, Pencil, Plus, TableProperties, Trash2
} from 'lucide-react'
import {editCsv, joinCsvText, parseCsv, type CsvEdit} from '../shared/csv.ts'
import {csvLinkTarget} from '../shared/csv-links.ts'
import type {Draft, Page, SpaceWindow} from './window.ts'
import {CsvSource} from './csv-source.tsx'
import './csv.css'

type Props = {app:SpaceWindow, page:Page, draft:Draft}
type Table = ReturnType<typeof parseCsv>
type Cell = {row:number,column:number}
type Session = Cell & {original:string,text:string,offset?:number,layout:ReturnType<typeof layout>}
type Menu = {anchor:HTMLElement,index:number,axis:'row'|'column'}
type Prompt = Extract<CsvEdit,{kind:'deleteRow'|'deleteColumn'|'renameColumn'|'insertColumn'}>
type Popup = {text:string,action:Menu|Prompt}

function readTable(text:string) {
  try { return {table:parseCsv(text)} }
  catch (error) { return {error:error as Error & {offset?:number}} }
}

export function CsvEditor({app,page,draft}:Props) {
  const {table,error} = useMemo(() => readTable(draft.text), [draft.text])
  useLayoutEffect(() => {
    if (!table && !page.edit && page === app.page) {
      page.edit = true
      app.changed()
    }
  },[app,page,page.edit,table])
  return page.edit || !table ? <CsvSource app={app} draft={draft} page={page} error={error}/> :
    <Grid app={app} draft={draft} page={page} table={table}/>
}

// A browser textarea uses LF. Keep the file's line endings on untouched
// lines and use its first separator for newly inserted lines.
function cellText(original:string, value:string) {
  if (!original.includes('\r')) return value
  const lines = original.split(/\r\n|\r|\n/), breaks = original.match(/\r\n|\r|\n/g)!
  const edited = value.split('\n')
  let tail = 0
  while (tail < Math.min(lines.length, edited.length) && lines.at(-1-tail) === edited.at(-1-tail)) tail++
  return joinCsvText(edited.map((line,i) => {
    if (!i) return line
    const index = i >= edited.length-tail ? i+lines.length-edited.length : i
    return (breaks[index-1] ?? breaks[0]) + line
  }))
}

function CellEditor({session,label,value,change}:{
  session:Session,label:string,value:string,change:(value:string)=>void
}) {
  const input = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const field = input.current!
    field.focus({preventScroll:true})
    const at = session.offset ?? field.textLength
    field.setSelectionRange(at,at)
  },[session])
  useLayoutEffect(() => {
    const field = input.current!
    field.style.height = 'var(--row-csv)'
    field.style.height = Math.min(160,field.scrollHeight) + 'px'
  },[value])
  return <textarea ref={input} rows={1} aria-label={label} spellCheck={false}
    value={value.replace(/\r\n?/g,'\n')} onChange={e => change(e.currentTarget.value)}/>
}

function cellOffset(element:HTMLElement,x:number,y:number) {
  const point = document.caretPositionFromPoint?.(x,y)
  const range = point ? null : document.caretRangeFromPoint?.(x,y)
  const text = element.firstChild?.firstChild
  if (text && (point?.offsetNode ?? range?.startContainer) === text) return point?.offset ?? range?.startOffset
}

function layout(table:Table) {
  const widths = table.header.map((name,column) => {
    const sample = table.rows.slice(0,40).map(row => row[column].length)
    return Math.max(130, Math.min(280, Math.max(name.length * 8 + 53, Math.max(0,...sample) * 8 + 38)))
  })
  const numeric = table.header.map((_,c) => table.rows.some(row => row[c]) &&
    table.rows.every(row => !row[c] || /^-?\d+(?:[.,]\d+)?$/.test(row[c])))
  let width = 46
  const starts = widths.map(w => { const x = width; width += w; return x })
  return {numeric,widths,starts,width:width+42}
}

const rowHeight = 38
const same = (cell:Cell|undefined,row:number,column:number) => cell?.row===row && cell.column===column
const columnName = (table:Table,index:number) => table.header[index] || 'Column '+(index+1)

function Grid({app,page,draft,table}:Props & {table:Table}) {
  const {rows,header} = table
  const text = draft.text
  const grid = useRef<HTMLDivElement>(null)
  const match = page.csvMatch?.rev === draft.rev && text === draft.saved && draft.conflict === undefined
    ? page.csvMatch : undefined
  // A return to this tab restores its scroll position, even after a search.
  const [focus,setFocus] = useState<Cell|undefined>(page.scrollLeft === undefined ? match : undefined)
  const placed = useRef<Cell>(undefined)
  const [session,setSession] = useState<Session>()
  const [popup,setPopup] = useState<Popup>()
  const [error,setError] = useState('')
  const [viewport,setViewport] = useState({x:page.scrollLeft ?? 0,y:page.scroll,w:innerWidth,h:innerHeight})
  const active = session?.text === text ? session : undefined
  const dimensions = useMemo(() => active?.layout ?? layout(table),[table,active])
  const {numeric,widths,starts,width} = dimensions
  // Only draw rows and cells near the viewport. The full colgroup sets the
  // widths, with spacer rows reserving the height outside the visible slice.
  const top = Math.min(rows.length, Math.max(0, Math.floor(viewport.y / rowHeight) - 6))
  const bottom = Math.min(rows.length, Math.ceil((viewport.y+viewport.h) / rowHeight) + 6)
  const left = Math.max(0, starts.findLastIndex(x => x < viewport.x) - 2)
  const end = starts.findIndex(x => x > viewport.x + viewport.w)
  const right = end < 0 ? header.length : Math.min(header.length, end + 2)

  useLayoutEffect(() => {
    const root = grid.current!
    root.scrollTo(page.scrollLeft ?? 0,page.scroll)
    const update = () => {
      page.scrollLeft = root.scrollLeft
      page.scroll = root.scrollTop
      setViewport({x:root.scrollLeft,y:root.scrollTop,w:root.clientWidth,h:root.clientHeight})
    }
    const observer = new ResizeObserver(update)
    observer.observe(root)
    root.addEventListener('scroll',update)
    update()
    return () => {observer.disconnect(); root.removeEventListener('scroll',update)}
  },[page])

  useLayoutEffect(() => {
    if (session && (!active || (placed.current===focus &&
      (active.row < top || active.row >= bottom || active.column < left || active.column >= right))))
      setSession(undefined)
    if (popup && popup.text !== text) setPopup(undefined)
  },[session,active,popup,text,focus,top,bottom,left,right])

  useLayoutEffect(() => {
    // A replacement may put an unrelated record under the search focus.
    if (focus && focus === page.csvMatch && !match) {
      grid.current?.querySelector<HTMLElement>('td:focus')?.blur()
      setFocus(undefined)
      return
    }
    // A row added at the end of a long file mounts after scrolling. Once
    // focus is placed, normal scrolling must not pull the editor back.
    if (!focus || placed.current===focus) return
    const root = grid.current!
    const {row,column} = focus
    if (!rows.length) {
      placed.current = focus
      root.querySelector<HTMLButtonElement>('[data-col="'+column+'"]')?.focus()
      return
    }
    const element = root.querySelector<HTMLElement>('[data-r="'+(row+1)+'"][data-c="'+column+'"]')
    if (!element) {
      root.scrollTo(starts[column]-46,row*rowHeight)
      setViewport({x:root.scrollLeft,y:root.scrollTop,w:root.clientWidth,h:root.clientHeight})
    } else {
      placed.current = focus
      element.scrollIntoView({block:'nearest',inline:'nearest'})
      if (!session) element.focus({preventScroll:true})
    }
  },[focus,match,top,bottom,left,right])

  function show(action:Menu|Prompt) { setPopup({text,action}) }
  function apply(edit:CsvEdit, editing?:Session) {
    if (app.page !== page || app.draft !== draft || draft.text !== text || editing && editing.text !== text) return
    try {
      const updated = editCsv(editing?.original ?? text,edit)
      setError('')
      if (editing) editing.text = updated
      if (updated !== text) app.edit(updated,editing)
      return true
    } catch (reason) { setError((reason as Error).message) }
  }
  function begin(cell:Cell,offset?:number,replace?:string) {
    const next = {...cell,original:text,text,offset,layout:dimensions}
    setFocus(cell)
    setSession(next)
    if (replace !== undefined) apply({...cell,kind:'set',value:replace},next)
  }
  function perform(edit:Exclude<CsvEdit,{kind:'set'|'updateRow'}>) {
    setPopup(undefined)
    if (!apply(edit)) return
    if (edit.kind === 'insertRow') {
      const cell = {row:edit.row,column:0}
      setFocus(cell)
      setSession({...cell,text:draft.text,original:draft.text,layout:dimensions})
    } else {
      setFocus({
        row:edit.kind==='deleteRow' ? Math.max(0,Math.min(edit.row,rows.length-2)) : 0,
        column:edit.kind==='deleteRow' ? 0 : edit.kind==='deleteColumn' ? Math.min(edit.column,header.length-2) : edit.column
      })
    }
  }
  function insert(row:number) { perform({kind:'insertRow',row,values:header.map(()=>'')}) }
  function keydown(e:KeyboardEvent<HTMLTableCellElement>, row:number,column:number) {
    const {key} = e
    if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || e.altKey) return
    if (active) {
      if (key === 'Escape') {
        e.preventDefault()
        if (draft.text === active.text && active.original !== text) app.edit(active.original,active)
        setError('')
        setSession(undefined)
        setFocus({row,column})
        return
      }
      if (key !== 'Tab' && (key !== 'Enter' || e.shiftKey)) return
    } else if (key === 'Enter' || key === 'F2' || key.length === 1 || key === 'Delete' || key === 'Backspace') {
      e.preventDefault()
      begin({row,column},undefined,key==='Enter' || key==='F2' ? undefined : key.length===1 ? key : '')
      return
    }
    if (key === 'Tab') {
      const index = row * header.length + column + (e.shiftKey ? -1 : 1)
      if (index < 0 || index >= rows.length * header.length) return
      row = Math.floor(index / header.length)
      column = index % header.length
    } else if (key === 'ArrowLeft') column--
    else if (key === 'ArrowRight') column++
    else if (key === 'ArrowUp') row--
    else if (key === 'ArrowDown' || key === 'Enter') row++
    else return
    e.preventDefault()
    setSession(undefined)
    setFocus({row:Math.max(0,Math.min(row,rows.length-1)),column:Math.max(0,Math.min(column,header.length-1))})
  }
  function menu(axis:Menu['axis'],index:number,anchor:HTMLElement) {
    show({axis,index,anchor})
  }
  const addColumn = () => show({kind:'insertColumn',column:header.length,name:''})
  const spacer = (count:number) => count > 0 && <tr aria-hidden="true">
    <td colSpan={header.length+2} style={{height:count*rowHeight}}/>
  </tr>
  const stop = focus && focus.row>=top && focus.row<bottom && focus.column>=left && focus.column<right ?
    focus : {row:top,column:left}
  return <section className="csv-editor" aria-label="CSV editor" onMouseDown={e => {
    // Let the click choose its target before blurring a wrapped cell can
    // resize the row and move the target away from the pointer.
    if (active && e.button===0 && e.target instanceof Element && !e.target.matches('textarea') &&
        e.target.closest('td[data-r],button'))
      e.preventDefault()
  }}>
    {error && <div role="alert" className="banner">{error}</div>}
    <div className="csv-grid" ref={grid} hidden={!header.length}>
      <table aria-label={draft.path.split('/').at(-1)} aria-rowcount={rows.length+1} style={{minWidth:width}}>
        <colgroup>
          <col style={{width:46}}/>
          {widths.map((w,c) => <col key={c} style={{width:w+Math.max(0,viewport.w-width)/widths.length}}/>)}
          <col style={{width:42}}/>
        </colgroup>
        <thead><tr>
          <th>#</th>
          {header.map((name,c) => <th scope="col" key={c} onContextMenu={e => {
            e.preventDefault(); menu('column',c,e.currentTarget)
          }}>
            <button type="button" className="csv-column" data-col={c} aria-haspopup="menu" title={columnName(table,c)}
              onClick={e => menu('column',c,e.currentTarget)}>
              <span className="ellipsis">{name || columnName(table,c)}</span><ChevronDown/>
            </button>
          </th>)}
          <th><button className="csv-add" title="Add column" aria-label="Add column" onClick={addColumn}><Plus/></button></th>
        </tr></thead>
        <tbody>
          {spacer(top)}
          {rows.slice(top,bottom).map((cells,i) => {
            const row = top + i
            return <tr key={row} aria-rowindex={row+2}>
              <th scope="row" onContextMenu={e => {e.preventDefault();menu('row',row,e.currentTarget)}}>
                <button className="csv-index" data-row={row+1} aria-label={'Row '+(row+1)+' actions'}
                  aria-haspopup="menu" onClick={e => menu('row',row,e.currentTarget)}><span>{row+1}</span><Ellipsis/></button>
              </th>
              {left > 0 && <td colSpan={left} aria-hidden="true"/>}
              {cells.slice(left,right).map((value,k) => {
                const column = left + k
                const editing = same(active,row,column) ? active : undefined
                const target = csvLinkTarget(draft.path,value)
                return <td data-r={row+1} data-c={column} key={column} tabIndex={same(stop,row,column) ? 0 : -1}
                  aria-current={same(match,row,column) || undefined}
                  style={{textAlign:numeric[column] ? 'right' : 'left'}}
                  onClick={e => {
                    if ((e.ctrlKey || e.metaKey) && (value.startsWith('./') || value.startsWith('../'))) {
                      e.preventDefault()
                      app.run(async () => {
                        if (!target || !app.data.tree.some(file => !file.dir && file.path === target))
                          throw Error('File unavailable: '+value)
                        await app.open(target,true)
                      })
                      return
                    }
                    if (!editing) begin({row,column},cellOffset(e.currentTarget,e.clientX,e.clientY))
                  }}
                  onBlur={e => {
                    if (editing && e.target instanceof HTMLTextAreaElement)
                      setSession(current => current===editing ? undefined : current)
                  }}
                  onContextMenu={e => {if (!editing) {e.preventDefault();menu('row',row,e.currentTarget)}}}
                  onKeyDown={e => keydown(e,row,column)}>
                  {editing ? <CellEditor session={editing} value={value} label={'Edit '+columnName(table,column)+' in row '+(row+1)}
                    change={next => apply({kind:'set',row,column,value:cellText(value,next)},editing)}/> :
                    <div className={'csv-value'+(target ? ' csv-link' : '')}
                      title={target ? value+'\nCtrl or Cmd + click to open in a new tab' : value}>
                      {value.replace(/\r\n?|\n/g,' ↵ ')}
                    </div>}
                </td>
              })}
              {right < header.length && <td aria-hidden="true" colSpan={header.length-right}/>}
              <td className="csv-tail"/>
            </tr>
          })}
          {spacer(rows.length-bottom)}
        </tbody>
      </table>
    </div>
    {header.length ? <button className="csv-more" onClick={() => insert(rows.length)}><Plus/>Add row</button> :
      <div className="csv-empty">
        <TableProperties/><h2>Start a table</h2><p>Add the first column or use the pencil to paste CSV text.</p>
        <button onClick={addColumn}><Plus/>Add column</button>
      </div>}
    {popup && popup.text===text && ('axis' in popup.action ?
      <Actions action={popup.action} table={table} close={() => setPopup(undefined)} insert={insert} show={show}/> :
      <Confirm edit={popup.action} table={table} close={() => setPopup(undefined)} perform={perform}/>)}
  </section>
}

function Actions({action,table,close,insert,show}:{
  action:Menu,table:Table,close:()=>void,insert:(row:number)=>void,show:(edit:Prompt)=>void
}) {
  const menu = useRef<HTMLDialogElement>(null)
  const {index,axis,anchor} = action
  const label = axis==='row' ? 'Row '+(index+1) : columnName(table,index)
  useLayoutEffect(() => {
    const element = menu.current!
    function place() {
      const {top,left,bottom} = anchor.getBoundingClientRect()
      element.style.left = Math.max(6,Math.min(left,innerWidth-element.offsetWidth-6))+'px'
      const y = bottom+element.offsetHeight+6 > innerHeight ? top-element.offsetHeight-3 : bottom+3
      element.style.top = Math.max(6,y)+'px'
    }
    element.showModal()
    place()
    window.addEventListener('resize',place)
    return () => {window.removeEventListener('resize',place); element.close()}
  },[anchor])
  function option(icon:ReactNode,name:string,select:()=>void,disabled=false) {
    return <button role="menuitem" className={name.startsWith('Delete')?'danger':''} disabled={disabled}
      onClick={select}>{icon}{name}</button>
  }
  return <dialog ref={menu} className="csv-menu" onCancel={close}
    onClick={event => { if (event.target===event.currentTarget) close() }}
    onKeyDown={e => {
      if (!['ArrowDown','ArrowUp'].includes(e.key)) return
      e.preventDefault()
      const items = [...e.currentTarget.querySelectorAll('button:enabled')] as HTMLButtonElement[]
      const active = items.indexOf(document.activeElement as HTMLButtonElement)
      items[(active+items.length+(e.key==='ArrowDown'?1:-1))%items.length].focus()
    }}>
    <div role="menu" aria-label={label}>
      <div className="ellipsis">{label}</div>
      {axis==='row' ? <>
        {option(<BetweenHorizontalStart/>,'Insert row above',() => insert(index))}
        {option(<BetweenHorizontalEnd/>,'Insert row below',() => insert(index+1))}
        <hr/>
        {option(<Trash2/>,'Delete row',() => show({kind:'deleteRow',row:index}))}
      </> : <>
        {option(<Pencil/>,'Rename column',() => show({kind:'renameColumn',column:index,name:table.header[index]}))}
        <hr/>
        {option(<BetweenVerticalStart/>,'Insert column left',() => show({kind:'insertColumn',column:index,name:''}))}
        {option(<BetweenVerticalEnd/>,'Insert column right',() => show({kind:'insertColumn',column:index+1,name:''}))}
        <hr/>
        {option(<Trash2/>,'Delete column',() => show({kind:'deleteColumn',column:index}),table.header.length===1)}
      </>}
    </div>
  </dialog>
}

function Confirm({edit,table,close,perform}:{
  edit:Prompt,table:Table,close:()=>void,perform:(edit:Prompt)=>void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [name,setName] = useState('name' in edit ? edit.name : '')
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    element.querySelector('input')?.select()
    return () => element.close()
  },[])
  const label = {insertColumn:'Add column',renameColumn:'Rename',deleteRow:'Delete row',deleteColumn:'Delete column'}[edit.kind]
  let title = edit.kind==='renameColumn' ? 'Rename column' : label
  let message = ''
  if (edit.kind==='deleteColumn') {
    title = 'Delete “'+columnName(table,edit.column)+'”?'
    const count = table.rows.filter(r => r[edit.column]).length
    message = 'This removes the column and '+count+' filled '+(count===1?'cell.':'cells.')
  } else if (edit.kind==='deleteRow') {
    title = 'Delete row '+(edit.row+1)+'?'
    message = table.rows[edit.row].filter(Boolean).join(' · ') || 'This row is empty.'
  }
  return <dialog className="csv-prompt" ref={dialog} onCancel={close} aria-label={title}>
    <form onSubmit={e => {
      e.preventDefault()
      if ('name' in edit) {
        if (name.trim()) perform({...edit,name})
      } else perform(edit)
    }}>
      <h2>{title}</h2>
      {'name' in edit ? <label>Column name
        <input required autoComplete="off" value={name} onChange={e => setName(e.currentTarget.value)}/>
      </label> : <p>{message}</p>}
      <footer>
        <button type="button" onClick={close}>Cancel</button>
        <button type="submit" className={'name' in edit?'csv-accept':'danger'}
          disabled={'name' in edit && !name.trim()}>{label}</button>
      </footer>
    </form>
  </dialog>
}
