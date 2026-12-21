import { build } from 'vite'
import { writeFileSync } from 'node:fs'

// The browser loads this document with a separate response policy. Only the
// trusted bootstrap is compiled here. Workspace code arrives over a private port.
const outputs = await build({
  configFile:false, logLevel:'error', publicDir:false,
  build: {write:false, lib:{entry:'client/runtime.ts',name:'SpaceFrame',formats:['iife']}}
})
const chunk = (Array.isArray(outputs) ? outputs : [outputs])
  .flatMap(output => 'output' in output ? output.output : [])
  .find(item => item.type === 'chunk')
if (!chunk || chunk.type !== 'chunk') throw Error('Frame build failed')
const bootstrap = chunk.code.replace(/<\/script/gi,'<\\/script')
writeFileSync('dist/frame.html', `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Custom view</title></head>
<body><script>"use strict";${bootstrap}</script></body></html>`)
