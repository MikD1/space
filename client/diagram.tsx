import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { DiagramError, renderMermaid } from './mermaid.ts'

export function Diagram({source, children}: {source: string, children: ReactNode}) {
  const [image, setImage] = useState<{src: string, width: number, height: number, dark: boolean} | {error: string}>()
  const [wide, setWide] = useState(false)
  const [full, setFull] = useState(false)
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    const {signal} = controller
    async function render() {
      try {
        const {svg, width, height, dark} = await renderMermaid(source, signal)
        // Keep generated markup out of the document, including its styles and links.
        if (!signal.aborted) setImage({src: 'data:image/svg+xml,' + encodeURIComponent(svg), width, height, dark})
      } catch (error) {
        if (!signal.aborted) setImage({error: error instanceof DiagramError ? error.message : ''})
      }
    }
    render()
    return () => controller.abort()
  }, [source])

  useLayoutEffect(() => {
    if (!image || 'error' in image) return
    const element = host.current!
    const measure = () => setWide(element.clientWidth < image.width)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [image])

  if (!image) return <div className="diagram" aria-busy="true">Rendering diagram…</div>
  if ('error' in image) return <div className="diagram">
    <div role="status"><span>Could not render Mermaid diagram.</span> {image.error}</div>
    {children}
  </div>
  const {dark, ...picture} = image
  const diagram = <img {...picture} className={dark ? 'dark' : undefined} alt="Mermaid diagram" onError={() => setImage({error: ''})}/>
  const label = full ? 'Fit diagram to note' : 'Show full-size diagram'
  return <div className="diagram" ref={host}>
    {wide ? <button style={{width: image.width}} aria-label={label} title={label}
      aria-expanded={full} onClick={() => setFull(!full)}>{diagram}</button> : diagram}
  </div>
}
