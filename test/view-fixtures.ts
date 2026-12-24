import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { serializeMetadata, type CustomView } from '../shared/views.ts'

// Install these test-only views just like any other workspace code. Neither
// fixture is available from the SDK or from a new workspace.
function fixture(directory:string, view:CustomView) {
  const read = (file:string) => readFileSync(join(import.meta.dirname,'fixtures',directory,file),'utf8')
  const source = {api:1,html:read('index.html'),css:read('styles.css'),js:read('view.js')}
  const root = '.space/views/' + view.implementation + '/'
  return {source,files:{
    [root+'view.md']:serializeMetadata(view),
    [root+'index.html']:source.html,
    [root+'styles.css']:source.css,
    [root+'view.js']:source.js
  }}
}

export const reading = {
  name:'Reading list',implementation:'reading',
  settings:{source:'Books/Reading List.md',filter:'All',sort:'Title'}
}

export function readingFixture() {
  return fixture('reading',reading)
}

export function projectFixture() {
  return fixture('groups',{name:'Project groups',implementation:'groups',settings:{folder:'Projects'}}).files
}
