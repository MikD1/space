import { useLayoutEffect, useRef, useState } from 'react'
import { Minus, MoveHorizontal, Plus } from 'lucide-react'
// The viewer reads globalThis.pdfjsLib when its module runs.
import {
  AnnotationEditorType, AnnotationMode, getDocument, GlobalWorkerOptions, PasswordException, PDFWorker,
  type PDFDocumentLoadingTask, type PDFDocumentProxy
} from 'pdfjs-dist'
import { EventBus, PDFViewer } from 'pdfjs-dist/web/pdf_viewer.mjs'
import workerUrl from 'pdfjs-dist/build/pdf.worker.mjs?worker&url'
import type { Page } from './window.ts'
import './pdf-reader.css'

GlobalWorkerOptions.workerSrc = workerUrl
const assets = new URL('/pdfjs/', location.origin).href
const fitWidth = 'page-width'
const maxPages = 10_000 // Above this PDF.js forces single-page mode.
const damaged = 'Could not open this PDF. It may be damaged.'
const streamError = 5 // PDF.js StreamKind.ERROR
type Props = {page:Page, base:string, base64:string}

// Keep only the page and its scale-independent offset, never the PDF or viewer.
const positions = new WeakMap<Page,{base:string, number:number, scale:string, left:number, top:number}>()

function pageError(number:number, total:number) {
  if (!Number.isSafeInteger(number) || number < 1) return 'Invalid PDF page. Page numbers start at 1.'
  if (number > total) return `Page ${number} is outside this PDF. The last page is ${total}.`
  return ''
}

// PDF.js may render the preceding page just after scrolling. Measure it too
// so replacing its placeholder cannot push the target out of view in WebKit.
async function prepareJump(pdf:PDFDocumentProxy, number:number) {
  const numbers = number === 1 ? [1] : [number - 1,number]
  const pages = await Promise.all(numbers.map(n => pdf.getPage(n)))
  return (viewer:PDFViewer) => {
    for (const page of pages) {
      const sheet = viewer.getPageView(page.pageNumber - 1)
      if (!sheet.pdfPage) sheet.setPdfPage(page)
    }
    viewer.currentPageNumber = number
  }
}

function Controls({viewer}:{viewer:PDFViewer}) {
  const [number,setNumber] = useState(viewer.currentPageNumber)
  const [scale,setScale] = useState(viewer.currentScale)
  const [draft,setDraft] = useState<string>()
  const [warning,setWarning] = useState('')
  const latest = useRef(0)
  useLayoutEffect(() => {
    const controller = new AbortController()
    const {signal} = controller
    viewer.eventBus.on('pagechanging',() => setNumber(viewer.currentPageNumber),{signal})
    viewer.eventBus.on('scalechanging',() => setScale(viewer.currentScale),{signal})
    return () => controller.abort()
  },[viewer])

  async function submit() {
    const pdf = viewer.pdfDocument
    if (draft === undefined || !pdf) return
    const request = ++latest.current
    const target = /^\d+$/.test(draft.trim()) ? Number(draft) : 0
    const message = pageError(target,viewer.pagesCount)
    setDraft(undefined)
    setWarning(message)
    if (message) return
    try {
      const jump = await prepareJump(pdf,target)
      if (request === latest.current && viewer.pdfDocument === pdf) jump(viewer)
    } catch {
      if (request === latest.current && viewer.pdfDocument === pdf) setWarning(`Could not display page ${target}.`)
    }
  }

  return <>
    <input aria-label="Page number" inputMode="numeric" value={draft ?? number}
      onFocus={e => { setWarning(''); e.currentTarget.select() }} onChange={e => setDraft(e.target.value)}
      onBlur={submit} onKeyDown={e => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') setDraft(undefined)
      }}/>
    <span>of {viewer.pagesCount}</span>
    <button className="square" title="Zoom out" aria-label="Zoom out" disabled={scale <= 0.1}
      onClick={() => viewer.decreaseScale()}><Minus/></button>
    <span>{Math.round(scale * 100)}%</span>
    <button className="square" title="Zoom in" aria-label="Zoom in" disabled={scale >= 25}
      onClick={() => viewer.increaseScale()}><Plus/></button>
    <button className="square" title="Fit to width" aria-label="Fit to width"
      onClick={() => viewer.currentScaleValue = fitWidth}><MoveHorizontal/></button>
    {warning && <div className="banner" role="alert">{warning}</div>}
  </>
}

function Document({page,base,base64,fail}:Props & {fail:(message:string)=>void}) {
  const host = useRef<HTMLDivElement>(null)
  const [viewer,setViewer] = useState<PDFViewer>()
  useLayoutEffect(() => {
    const container = host.current!
    const controller = new AbortController()
    const {signal} = controller
    const worker = new PDFWorker()
    let task:PDFDocumentLoadingTask | undefined
    let reader:PDFViewer | undefined
    let tooTall = false
    function checkHeight() {
      // Some engines clamp scrollHeight and silently land on an earlier page.
      const last = reader?.viewer?.lastElementChild
      if (last instanceof HTMLElement && last.offsetTop + last.offsetHeight > container.scrollHeight + 1) {
        tooTall = true
        fail('This PDF is too tall at this zoom. Reopen it in a narrower tab.')
      }
    }
    const resize = new ResizeObserver(() => {
      if (reader?.currentScaleValue === fitWidth) reader.currentScaleValue = fitWidth
      checkHeight()
      reader?.update()
    })

    async function open() {
      await worker.promise
      if (signal.aborted) return
      // PDF.js 6.5 can report a successful render after an image or stream failed.
      // Its obj and commonobj messages both end with the object type and payload.
      worker.port.addEventListener('message',({data:{action,data,reason,stream}}) => {
        if (reason?.message === 'Image exceeded maximum allowed size and was removed.')
          return fail('This PDF contains an image larger than 33,554,432 pixels.')
        const missingImage = (action === 'obj' || action === 'commonobj') &&
          data.at(-2) === 'Image' && data.at(-1) === null
        if (missingImage || stream === streamError && reason?.name === 'UnknownErrorException') fail(damaged)
      },{signal})
      task = getDocument({
        worker, data:atob(base64), cMapUrl:assets+'cmaps/', standardFontDataUrl:assets+'standard_fonts/',
        wasmUrl:assets+'wasm/', useWorkerFetch:true, useWasm:false, disableFontFace:true,
        disableAutoFetch:true, stopAtErrors:true, maxImageSize:32 * 1024 * 1024
      })
      const pdf = await task.promise
      if (signal.aborted) return
      if (pdf.numPages > maxPages) return fail('This PDF exceeds the 10,000-page limit.')
      const position = positions.get(page)
      const saved = position?.base === base ? position : undefined
      const number = saved?.number ?? page.pdfPage ?? 1
      const message = pageError(number,pdf.numPages)
      if (message) return fail(message)
      const jump = await prepareJump(pdf,number)
      if (signal.aborted) return
      const eventBus = new EventBus()
      const options = {
        container, eventBus, abortSignal:signal, annotationMode:AnnotationMode.DISABLE,
        annotationEditorMode:AnnotationEditorType.DISABLE, enableAutoLinking:false,
        enableSelectionRendering:false, maxCanvasPixels:8 * 1024 * 1024
      }
      const view = reader = new PDFViewer(options)
      eventBus.on('scalechanging',checkHeight,{signal})
      eventBus.on('pagesinit',() => {
        jump(view)
        view.currentScaleValue = saved?.scale ?? fitWidth
        if (saved) {
          const top = view.getPageView(number - 1).div.offsetTop
          container.scrollTo(saved.left * view.currentScale,top + saved.top * view.currentScale)
        }
        eventBus.on('pagechanging',checkHeight,{signal})
        resize.observe(container)
        setViewer(view)
      },{signal})
      eventBus.on('pagerendered',({error,pageNumber}:{error?:Error,pageNumber:number}) => {
        if (error) fail(`Could not display page ${pageNumber} of this PDF.`)
      },{signal})
      view.setDocument(pdf)
      await view.pagesPromise
    }

    open().catch(error => {
      if (!signal.aborted) fail(error instanceof PasswordException ? 'This PDF is password-protected.' : damaged)
    })
    return () => {
      resize.disconnect()
      controller.abort()
      if (reader?.pagesCount && !tooTall) {
        const number = reader.currentPageNumber
        const top = reader.getPageView(number - 1).div.offsetTop
        positions.set(page,{base,number,scale:reader.currentScaleValue,
          left:container.scrollLeft / reader.currentScale,top:(container.scrollTop - top) / reader.currentScale})
      }
      reader?.setDocument(null)
      void reader?.l10n?.destroy()
      if (task) void task.destroy().catch(() => {}).finally(() => worker.destroy())
      else worker.destroy()
    }
  },[page,base,base64,fail])

  return <section className="pdf-reader" aria-label="PDF reader">
    <div className="pdf-controls">
      {viewer ? <Controls viewer={viewer}/> : <div role="status">Opening PDF…</div>}
    </div>
    <div className="pdf-pages">
      <div className="pdf-scroll scroll" tabIndex={0} ref={host}><div className="pdfViewer"/></div>
    </div>
  </section>
}

export default function PdfReader(props:Props) {
  const [error,setError] = useState('')
  if (error) return <div role="alert" className="file-info scroll">{error}</div>
  return <Document {...props} fail={setError}/>
}
