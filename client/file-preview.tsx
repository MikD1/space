import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { EditorState } from '@codemirror/state'
import { EditorView, keymap, lineNumbers, placeholder } from '@codemirror/view'
import { standardKeymap } from '@codemirror/commands'
import { File } from 'lucide-react'
import type { FilePreviewData } from '../shared/api.ts'
import { csvPath } from '../shared/csv.ts'
import type { Page, SpaceWindow } from './window.ts'
import './file-preview.css'

type Props = {app:SpaceWindow, page:Page}

const PdfReader = lazy(() => import('./pdf-reader.tsx').catch(() => ({
  default: () => <div role="alert" className="file-info scroll">Could not load the PDF reader. Reload Space and try again.</div>
})))

// A snapshot anchors both axes to the visible lines without retaining the document.
const positions = new WeakMap<Page,{base:string,position:ReturnType<EditorView['scrollSnapshot']>}>()

function PlainText({page,text,base}:{page:Page,text:string,base:string}) {
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const saved = positions.get(page)
    const view = new EditorView({
      parent:host.current!,
      doc:text,
      scrollTo:saved?.base === base ? saved.position : undefined,
      extensions:[
        EditorState.readOnly.of(true), EditorView.editable.of(false),
        EditorView.contentAttributes.of({'aria-label':'Plain text',tabindex:'0'}),
        lineNumbers(), placeholder('Empty file'), keymap.of(standardKeymap)
      ]
    })
    return () => {
      positions.set(page,{base,position:view.scrollSnapshot()})
      view.destroy()
    }
  },[page,text,base])
  return <div className="file-text" ref={host}/>
}

function Picture({page,data}:{page:Page,data:Extract<FilePreviewData,{kind:'image'}>}) {
  const host = useRef<HTMLDivElement>(null)
  const [dimensions,setDimensions] = useState<{width:number,height:number}>()
  const [large,setLarge] = useState(false)
  const [full,setFull] = useState(!!page.actualSize)
  const [failed,setFailed] = useState(false)
  const src = useMemo(() => 'data:'+data.mime+';base64,'+data.base64,[data])
  useLayoutEffect(() => {
    if (!dimensions || !host.current) return
    const container = host.current
    const observer = new ResizeObserver(([{contentRect}]) => {
      setLarge(dimensions.width > contentRect.width || dimensions.height > contentRect.height)
    })
    observer.observe(container)
    container.scrollTo(page.scrollLeft ?? 0,page.scroll)
    return () => {
      observer.disconnect()
      page.scroll = container.scrollTop
      page.scrollLeft = container.scrollLeft
    }
  },[dimensions,page])
  if (failed) return <div className="file-info scroll" role="alert">Could not display this image.</div>
  const label = full ? 'Fit image to tab' : 'Show full-size image'
  return <div className="file-image scroll" ref={host}>
    <button aria-expanded={full} disabled={!large && !full} aria-label={label} title={large || full ? label : undefined}
      onClick={() => setFull(page.actualSize = !full)}>
      <img src={src} alt={page.path.split('/').at(-1)}
        onLoad={({currentTarget:img}) => setDimensions({width:img.naturalWidth,height:img.naturalHeight})}
        onError={() => setFailed(true)}/>
    </button>
  </div>
}

function Preview({app,page,base}:Props & {base:string}) {
  const [data,setData] = useState<FilePreviewData>()
  const [error,setError] = useState('')
  const {path} = page
  useEffect(() => {
    let active = true
    app.link.call<FilePreviewData>('preview',{path,base}).then(result => {
      if (!active) return
      if (csvPath(path) && result.kind === 'text' && !result.truncated)
        app.openCsv(page,{path,rev:base,text:result.text})
      else setData(result)
    }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : 'File unavailable.')
    })
    return () => { active = false }
  },[app,page,path,base])
  if (error) return <div role="alert" className="file-info scroll">{error}</div>
  if (!data) return <div role="status" className="file-info scroll">Opening file…</div>
  if (data.kind === 'image') return <Picture page={page} data={data}/>
  if (data.kind === 'pdf') return <Suspense fallback={<div role="status" className="file-info scroll">Opening PDF…</div>}>
    <PdfReader page={page} base={base} base64={data.base64}/>
  </Suspense>
  if (data.kind === 'text') return <>
    {data.truncated && <div role="status" className="banner">Truncated preview. Showing the first 1 MiB.</div>}
    <PlainText page={page} text={data.text} base={base}/>
  </>
  const name = path.split('/').at(-1)!
  const extension = name.match(/\.([a-z0-9]+)$/i)?.[1].toUpperCase()
  return <section className="file-info scroll" role="status">
    <File aria-hidden/>
    <strong>{name}</strong>
    <span>{extension ?? 'Binary'} file · {data.size.toLocaleString('en-US')} {data.size === 1 ? 'byte' : 'bytes'}</span>
    <span>Preview unavailable for this file type.</span>
  </section>
}

export function FilePreview({app,page}:Props) {
  const file = app.data.tree.find(item => !item.dir && item.path === page.path)
  if (!file) return <div role="alert" className="file-info scroll">File unavailable.</div>
  if (page.pdfPage === 0) return <div role="alert" className="file-info scroll">Invalid PDF page. Page numbers start at 1.</div>
  // Never reuse rendered bytes after a move, revision change or reconnection.
  return <Preview key={JSON.stringify([file.path,file.rev,app.link.session?.window])}
    app={app} page={page} base={file.rev}/>
}
