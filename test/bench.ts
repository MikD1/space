// Run from the project root with node test/bench.ts [notes] [conversations].
// This measures the HTTP path including Git startup and the workspace observer.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { start } from '../server/http.ts'
import { writeTranscript, type SearchResult } from '../shared/search.ts'

const notes = Number(process.argv[2] ?? 3000)
const chats = Number(process.argv[3] ?? 2000)
assert.ok([notes,chats].every(n => Number.isSafeInteger(n) && n > 0))
const changes = Math.min(1000,notes)
const paragraph = 'The Kyoto house needs a larger kitchen. Choose the faucet after measuring the sink. ' +
  'Зелёный сад рядом с домом. Review the earlier proposal with the contractor. '
function note(i: number, version: string) {
  return '# Project ' + i + '\n\n' + version + '\n\n' +
    Array.from({length:3},(_,j) =>
      '## Phase ' + j + '\n\n' + paragraph.repeat(2) + 'See [[Project ' + ((i+1)%notes) + ']].\n\n' +
      '- [ ] Order samples 📅 2027-01-03\n- [x] Make an estimate\n\n').join('')
}
function summary(samples: number[]) {
  const values = samples.toSorted((a,b) => a-b)
  const percentile = (fraction: number) => Number(values[Math.ceil(values.length*fraction)-1].toFixed(1))
  return { queries:values.length, p50:percentile(0.5), p95:percentile(0.95), max:percentile(1) }
}
const root = mkdtempSync(join(tmpdir(),'space-benchmark-'))
const path = (i: number) => join(root,'Project ' + i + '.md')
let service: Awaited<ReturnType<typeof start>> | undefined
try {
  let bytes = 0
  mkdirSync(join(root,'.space/chats'),{recursive:true})
  for (let i=0; i<notes; i++) {
    const text = note(i,'Original')
    bytes += Buffer.byteLength(text)
    writeFileSync(path(i),text)
  }
  for (let i=0; i<chats; i++) {
    const id = 'chat' + i
    const text = writeTranscript({ id, title:'Renovation ' + i, messages:
      Array.from({length:6},(_,j) => ({ id:'m' + j, role:j%2 ? 'assistant' : 'user', text:paragraph + i + '/' + j }))
    })
    bytes += Buffer.byteLength(text)
    writeFileSync(join(root,'.space/chats',id+'.md'),text)
  }
  // Linux reports the resident high water mark for this process image
  // separately from the launcher and short-lived Git subprocesses.
  const peakRss = () => Number(/^VmHWM:\s+(\d+)/m.exec(readFileSync('/proc/self/status','utf8'))![1])
  const before = process.memoryUsage.rss()
  const startup = performance.now()
  service = await start(root,0)
  const listening = performance.now()
  const origin = service.url
  async function post(data?: object) {
    const result = await fetch(origin + (data ? '/api' : '/api/session'), {
      method:'POST', headers:{Origin:origin,'Content-Type':'application/json'}, body:JSON.stringify(data ?? {})
    })
    const body = await result.json()
    if (!result.ok) throw Error(body.error)
    return body
  }
  const {window,session} = await post()
  const terms = ['ky','fauc','зеленыи','missing-term','зеленый']
  async function query(samples: number[], term = terms[samples.length % terms.length]) {
    const begin = performance.now()
    const {result} = await post({window,session,action:'search',args:{query:term,limit:20}})
    samples.push(performance.now()-begin)
    const page = result as SearchResult
    assert.deepEqual(page.coverage.skipped,[])
    return page
  }
  async function measure(complete: (page: SearchResult) => boolean, term?: string) {
    const samples: number[] = []
    let page: SearchResult
    do {
      if (samples.length) await pause(20)
      page = await query(samples,term)
      assert.ok(performance.now()-startup < 180_000,'Benchmark timed out')
    } while (page.coverage.partial || !complete(page))
    return summary(samples)
  }
  const scan = await measure(page => page.coverage.indexed === notes+chats)
  const ready = performance.now()
  const idle: number[] = []
  for (let i=0;i<30;i++) await query(idle)

  const bulkStart = performance.now()
  let written = false
  async function replace() {
    for (let i=0;i<changes;i+=25) {
      await Promise.all(Array.from({length:Math.min(25,changes-i)},(_,j) =>
        writeFile(path(i+j),note(i+j,'Revised ' + (i+j) + '!'))))
    }
    written = true
  }
  const [bulk] = await Promise.all([
    measure(page => written && page.items.length === 1,'Revised ' + (changes-1) + '!'), replace()
  ])
  const settled = performance.now()
  let cursor = 0, count = 0
  do {
    const {result} = await post({window,session,action:'search',args:{query:'Revised ',limit:200,cursor}})
    assert.equal(result.coverage.partial,false)
    count += result.items.length
    cursor = result.next
  } while (cursor)
  assert.equal(count,changes)
  console.log(JSON.stringify({
    node:process.version, notes, conversations:chats, messages:6*chats, tasks:notes*6, bytes,
    filesChanged:changes, listenMs:Math.round(listening-startup), readyMs:Math.round(ready-startup),
    bulkMs:Math.round(settled-bulkStart), initialRssMiB:Math.round(before/1024**2),
    peakRssMiB:Math.round(peakRss()/1024),
    httpSearchMs:{scan, idle:summary(idle), bulk}
  },null,2))
} finally {
  await service?.close()
  rmSync(root,{recursive:true,force:true})
}
