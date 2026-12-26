import type { RenderResult } from 'mermaid'

type Diagram = Pick<RenderResult, 'svg' | 'width' | 'height'> & {dark: boolean}

export class DiagramError extends Error {}

// Keep one layout in flight. A slow diagram can then be stopped without
// dropping the other blocks, and only the active one spends its time budget.
let worker: Worker | undefined
let queue = Promise.resolve()

export function renderMermaid(source: string, signal: AbortSignal) {
  const request = queue.then(async () => {
    signal.throwIfAborted()
    // Match Mermaid's limit before copying a large source into the worker.
    if (source.length > 50_000) throw new DiagramError('The diagram exceeds 50,000 characters.')
    const active = worker ??= new Worker(new URL('./mermaid-worker.ts', import.meta.url), {type: 'module'})
    const {promise, resolve, reject} = Promise.withResolvers<Diagram>()
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(5000)])
    const stop = (event: Event) => {
      event.preventDefault()
      active.terminate()
      worker = undefined
      reject(signal.reason ?? new DiagramError(deadline.aborted ? 'Rendering timed out.' : 'Mermaid renderer unavailable.'))
    }
    active.onmessage = ({data}: MessageEvent<Diagram | string>) => {
      if (typeof data === 'string') reject(new DiagramError(data))
      else resolve(data)
    }
    active.onerror = active.onmessageerror = stop
    deadline.addEventListener('abort', stop)
    try {
      active.postMessage(source)
      return await promise
    } finally {
      deadline.removeEventListener('abort', stop)
      active.onmessage = active.onerror = active.onmessageerror = null
    }
  })
  queue = request.then(() => {}, () => {})
  return request
}
