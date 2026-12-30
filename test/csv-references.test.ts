import test from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { local } from './control.ts'
import type { CsvLinksResult } from '../shared/api.ts'

test('Codex checks CSV references by source, target or missing file and reports incomplete coverage',async t => {
  const source = 'Travel/Trips.csv', target = 'Travel/Trips/One #1.md'
  const cover = '.space/attachments/2026-12/Cover.webp'
  const {call,send,app,root,put} = await local(t,{
    [source]:'title,note,cover\n"Trip\nA",./Trips/One #1.md,../'+cover+'\nTrip B,./Missing.md,\nTrip C,Trips/One #1.md,../../outside.jpg\n',
    [target]:'# Trip A', [cover]:'image',
    'List.csv':'note\n./Travel/Trips/One #1.md\n./.space/settings.json\n',
    'Bad.csv':'a,b\n1',
    '.space/attachments/import.csv':'note\n./hidden.md'
  })
  await send('review')
  const query = (args:object) => call('csvLinks',{...args}) as Promise<CsvLinksResult>
  const revision = app.workspace.store.revision(source)
  const incoming = await query({target,limit:1})
  assert.deepEqual(incoming.coverage,{partial:true,indexing:false,indexed:2,total:3,skipped:['Bad.csv']})
  assert.equal(incoming.items.length,1)
  assert.equal(incoming.items[0].source,'List.csv')
  assert.equal(incoming.next,1)
  const second = await query({target,cursor:incoming.next,limit:1})
  assert.deepEqual(second.items,[{source,rev:revision,row:0,column:1,target,missing:false}])
  assert.equal(second.next,undefined)
  const broken = await query({source,missing:true})
  assert.deepEqual(broken.items,[{source,rev:revision,row:1,column:1,target:'Travel/Missing.md',missing:true}])
  assert.equal(broken.coverage.partial,false)
  assert.equal((await query({})).items.length,4)
  assert.deepEqual((await query({source,target:cover})).items,[{source,rev:revision,row:0,column:2,target:cover,missing:false}])
  rmSync(join(root,cover))
  put('Travel/Missing.md','# Restored')
  assert.deepEqual((await query({source,missing:true})).items,[{source,rev:revision,row:0,column:2,target:cover,missing:true}])
  assert.deepEqual((await query({source:'Unknown.csv'})).coverage.skipped,['Unknown.csv'])
  await assert.rejects(query({target:'.space/settings.json'}),/Invalid arguments/)
  await assert.rejects(query({source:'.space/attachments/import.csv'}),/Invalid arguments/)
})

test('an unreadable folder affects workspace CSV coverage without blocking a specific table', {
  skip:process.getuid?.() === 0 && 'Root can read mode 000 folders'
}, async t => {
  const source = 'Refs.csv'
  const {root,send,call} = await local(t,{[source]:'Note\n./A.md','A.md':'A','Private/Hidden.csv':'Note\n../A.md'})
  await send('review')
  const dir = join(root,'Private')
  chmodSync(dir,0)
  try {
    const localLinks = await call('csvLinks',{source}) as CsvLinksResult
    assert.equal(localLinks.items[0].missing,false)
    assert.equal(localLinks.coverage.partial,false)
    const global = await call('csvLinks') as CsvLinksResult
    assert.equal(global.coverage.partial,true)
    assert.deepEqual(global.coverage.skipped,['Private'])
    assert.deepEqual(global.items,localLinks.items)
  } finally { chmodSync(dir,0o700) }
})
