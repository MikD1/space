import { initialize, MermaidError, render } from 'mermaid'

initialize({securityLevel: 'stricter', imageLabels: false, deterministic: true})

function hint(error: unknown) {
  if (error instanceof MermaidError) {
    if (error.code === 'UNSUPPORTED_DIAGRAM') return 'Unsupported diagram type.'
    if (error.code === 'LIMIT') return 'The diagram is too large or complex.'
    if (error.code === 'SYNTAX' || error.code === 'SEMANTIC') {
      const text = error.shortMessage
      return 'Line ' + error.line + '. ' + (text.length > 180 ? text.slice(0, 179) + '…' : text)
    }
  }
  return 'Mermaid renderer unavailable.'
}

self.onmessage = async ({data}: MessageEvent<string>) => {
  try {
    const {svg, width, height} = await render('diagram', data)
    self.postMessage({svg, width, height})
  } catch (error) {
    self.postMessage(hint(error))
  }
}
