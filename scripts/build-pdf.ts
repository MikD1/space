import { copyFileSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// The PDF.js worker resolves these names at runtime. Keep the matching data
// and JavaScript decoders local, without shipping the PDF scripting engine.
const source = 'node_modules/pdfjs-dist'
for (const folder of ['cmaps','standard_fonts','wasm']) {
  const target = join('dist/pdfjs',folder)
  mkdirSync(target,{recursive:true})
  for (const name of readdirSync(join(source,folder))) {
    if (folder === 'wasm' && !name.endsWith('_nowasm_fallback.js') && !name.startsWith('LICENSE')) continue
    copyFileSync(join(source,folder,name),join(target,name))
  }
}
copyFileSync(join(source,'LICENSE'),'dist/pdfjs/LICENSE')
