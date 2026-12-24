import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { start } from '../server/http.ts'
import { rev } from '../server/store.ts'
import { validate } from '../shared/api.ts'
import { linksResult, type LinksArgs } from '../shared/search.ts'

async function fixture(t: TestContext, files: Record<string,string|Buffer>) {
  const root = mkdtempSync(join(tmpdir(),'space-links-'))
  const write = (path: string, value: string | Buffer) => {
    mkdirSync(dirname(join(root,path)),{recursive:true})
    writeFileSync(join(root,path),value)
  }
  for (const [path,text] of Object.entries(files)) write(path,text)
  const app = await start(root,0)
  t.after(async () => {
    await app.close()
    rmSync(root,{recursive:true,force:true})
  })
  const query = async (args: LinksArgs = {}) => linksResult.parse(await app.execute('window','links',args))
  for (let i=0;i<500;i++) {
    if (!(await query()).coverage.indexing) return {app,query,write}
    await pause(20)
  }
  throw Error('Link index did not finish')
}

test('link pages point to each source occurrence and resolve definitions by exact path', async t => {
  const source = 'Plans/Trip.md', target = 'Places/Kyoto.md'
  const text = [
    '\ufeff🗾 Visit [[Places/Kyoto]] together. Then [[Places/Kyoto]].',
    'See [our plan](../Places/Kyoto.md#spring) in April.',
    'Repeat [it][city] and [city].',
    'Also [[Kyoto]], [[Archive/Kyoto]] and [new](New%20place.md).',
    '`[[Skip]]` ![image](Missing.md) ![alt][city] [pdf](Map.pdf) [site](https://site.test/A.md)',
    '[[.space/chats/secret]] [[Hidden/.git/Secret]] [[Saved.view]] [x](../.space/A.md)',
    '~~~', '[[Example]]', '~~~', '',
    '[city]: ../Places/Kyoto.md', '[unused]: Unused.md'
  ].join('\r\n')
  const {app,query} = await fixture(t,{
    [source]:text,[target]:'', 'Archive/Kyoto.md':'', 'Today.md':'[[Places/Kyoto]]',
    '.space/Private.md':'[[Places/Kyoto]]','Hidden.view.md':'[[Places/Kyoto]]'
  })
  const before = app.workspace.history.rows(true)
  const all = await query()
  assert.equal(all.coverage.partial,false)
  assert.equal(all.coverage.total,4)
  assert.deepEqual(all.items.map(link => link.target),[
    target,target,target,target,target,'Kyoto.md','Archive/Kyoto.md','Plans/New place.md',target
  ])
  const first = await query({target,limit:3})
  assert.equal(first.next,3)
  const next = await query({target,limit:3,cursor:first.next})
  assert.equal(next.next,undefined)
  assert.deepEqual([...first.items,...next.items],all.items.filter(link => link.target === target))
  const {items} = await query({source,target})
  assert.ok(items.every(item => item.source === source && item.rev === rev(Buffer.from(text))))
  assert.deepEqual(items.map(({from,to}) => text.slice(from,to)),[
    '[[Places/Kyoto]]','[[Places/Kyoto]]','[our plan](../Places/Kyoto.md#spring)','[it][city]','[city]'
  ])
  assert.deepEqual(items.map(({excerpt,highlight,length}) => excerpt.slice(highlight,highlight+length)),
    ['Kyoto','Kyoto','our plan','it','city'])
  assert.equal(items[2].excerpt,'See our plan in April.')
  assert.deepEqual((await query({target:'places/Kyoto.md'})).items,[])
  assert.deepEqual((await query({source:target})).items,[])
  assert.deepEqual(app.workspace.history.rows(true),before)
})

test('links track move, undo and skipped sources with note-only coverage', async t => {
  const source = 'A.md', target = 'B.md', text = '[[B]] and [again](B.md)'
  const {app,query,write} = await fixture(t,{
    [source]:text, [target]:'hello', 'Broken.md':'', '.space/chats/c.md':'invalid'
  })
  const before = await query({target})
  assert.equal(before.coverage.partial,false)
  const move = await app.execute('window','move',{
    path:target,to:'New.md',base:rev(Buffer.from('hello'))
  },'move') as {change:{id:string}}
  const moved = (await query({source})).items
  assert.deepEqual(moved.map(link=>link.target),['New.md','New.md'])
  assert.notEqual(moved[0].rev,before.items[0].rev)
  assert.deepEqual((await query({target})).items,[])
  await app.execute('window','undo',{id:move.change.id},'undo')
  assert.deepEqual((await query({target})).items,before.items)
  write('Broken.md',Buffer.from([255]))
  app.index.update(['Broken.md'])
  const partial = await query({target})
  assert.deepEqual(partial.coverage.skipped,['Broken.md'])
  assert.equal(partial.coverage.partial,true)
  assert.deepEqual((await query({source})).coverage.skipped,[])
  write(source,'\0')
  write('Broken.md','[[B]]')
  app.index.update([source,'Broken.md'])
  const after = await query({target})
  assert.deepEqual(after.coverage.skipped,[source])
  assert.deepEqual(after.items.map(link=>link.source),['Broken.md'])
})

test('large pages keep bounded excerpts and UTF-16 offsets across surrogate pairs', async t => {
  const text = '😄' + 'a'.repeat(79) + '[' + 'b'.repeat(99) + '😄](B.md)' + 'c'.repeat(99) + '😄' +
    '\n[[B]]'.repeat(201)
  const {query} = await fixture(t,{'A.md':text})
  const first = await query({limit:200})
  assert.equal(first.next,200)
  const [hit] = first.items
  assert.equal(hit.excerpt,'a'.repeat(79)+'b'.repeat(99)+'c'.repeat(99))
  assert.ok(hit.excerpt.isWellFormed())
  assert.equal(hit.excerpt.slice(hit.highlight,hit.highlight+hit.length),'b'.repeat(99))
  assert.equal(text.slice(hit.from,hit.to),'['+'b'.repeat(99)+'😄](B.md)')
  const last = await query({cursor:first.next})
  assert.equal(last.items.length,2)
  assert.equal(last.next,undefined)
  assert.ok(last.items[0].from>first.items[199].from)
})

test('links reject unsupported filters and non-note selectors', () => {
  for (const path of ['../Home.md','/A.md','.space/chats/id.md','.SPACE/Work.md','X/.git/B.md','a.view.md','x.pdf','']) {
    assert.throws(() => validate('links',{source:path}))
    assert.throws(() => validate('links',{target:path}))
  }
  for (const args of [{cursor:-1},{limit:201},{limit:0},{scope:'chats'}])
    assert.throws(() => validate('links',args))
})
