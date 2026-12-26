import { initialize, MermaidError, prepare, renderSync } from 'mermaid'

initialize({securityLevel: 'stricter', imageLabels: false, deterministic: true})

// Only these themes draw light text on transparent SVG. Setting darkMode
// alone leaves the default theme's dark labels in place.
const darkThemes = new Set(['dark', 'classic-dark', 'neo-dark', 'redux-dark', 'redux-dark-color'])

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
    const {config} = await prepare(data)
    // The reader is light even when the OS asks an embedded SVG for dark colors.
    const options = config.theme === 'auto' ? {config: {secure: ['theme']}} : undefined
    const {svg, width, height} = renderSync(data, options)
    const dark = darkThemes.has(config.theme ?? '')
    self.postMessage({svg, width, height, dark})
  } catch (error) {
    self.postMessage(hint(error))
  }
}
