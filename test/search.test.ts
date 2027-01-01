import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import type { Worker } from 'node:worker_threads'
import { execFileSync } from 'node:child_process'
import { start } from '../server/http.ts'
import { SearchIndex } from '../server/search.ts'
import { Store, rev } from '../server/store.ts'
import { csvLimit } from '../shared/csv.ts'
import { readTranscript, searchResult, writeTranscript, type Transcript, type SearchResult } from '../shared/search.ts'

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(),'space-search-'))
  const path = (file: string) => join(root,file)
  const write = (file: string, value: string | Buffer) => {
    mkdirSync(dirname(path(file)),{recursive:true})
    writeFileSync(path(file),value)
  }
  const workers: SearchIndex[] = []
  const open = () => {
    const index = new SearchIndex(root)
    workers.push(index)
    return index
  }
  t.after(async () => {
    for (const index of workers) await index.close()
    rmSync(root,{recursive:true,force:true})
  })
  return {root,path,write,open}
}

async function settle(index: SearchIndex, query = '', hits?: number) {
  for (let i=0;i<500;i++) {
    const result = await index.execute('search',{query,limit:200})
    if (!result.coverage.indexing && (hits === undefined || result.items.length === hits)) return result
    await pause(20)
  }
  throw Error('Index did not converge for ' + query)
}

const discussion: Transcript = {
  id:'trip', title:'Book tickets', pinned:'unindexed-metadata',
  messages:[
    { id:'before', role:'user', text:'Should we stay in Osaka?\r\n\n## Assistant\n> quoted\n' },
    { id:'final', role:'assistant', text:'Book Kyoto. Kyoto has a direct train.', assignment:'ticket' }
  ]
}

test('substring ranking, one excerpt per line or message, Unicode source offsets and portable chat IDs', async t => {
  const {write,open} = fixture(t)
  const source = '# Guide\r\nİ 🦉 Ёлка на зеленой улице. Kyoto Kyoto\r\n- [ ] Faucet'
  write('A.md',source)
  write('Kyoto.md','# Kyoto\nNo duplicate title')
  write('Osaka.md','Osaka')
  write('Z.md','# Kyoto itinerary')
  const transcript = writeTranscript(discussion)
  assert.deepEqual(readTranscript(transcript),discussion)
  assert.throws(() => writeTranscript({...discussion,messages:[discussion.messages[0],discussion.messages[0]]}))
  write('.space/chats/trip.md',transcript)
  for (const path of ['.git/ignored.md','.space/Private.md','Saved.view.md','Export.json','Book.pdf'])
    write(path,'- [ ] Kyoto')
  const index = open()
  const all = await settle(index,'kY')
  assert.deepEqual(all.items.map(hit => {
    assert.ok(hit.kind !== 'csv')
    return [hit.path,hit.titleMatch]
  }),[
    ['Kyoto.md',true],['Z.md',true],['A.md',false],['.space/chats/trip.md',false]
  ])
  const first = await index.execute('search',{query:'ky',limit:2})
  assert.equal(first.coverage.partial,false)
  assert.equal(first.next,2)
  const last = await index.execute('search',{query:'KY',limit:2,cursor:first.next})
  assert.deepEqual([...first.items,...last.items],all.items)
  assert.equal(last.next,undefined)
  const osaka = await index.execute('search',{query:'Osaka',scope:'notes'})
  assert.equal(osaka.items.length,1)
  assert.equal(osaka.items[0].kind,'note')
  assert.equal(osaka.items[0].to,5)
  await assert.rejects(index.execute('search',{query:'ky',limit:201}))
  for (const [query, expected] of [['елка','Ёлка'],['ЗЕЛЁНОЙ','зеленой'],['fauc','Fauc']]) {
    const {items} = await index.execute('search',{query,scope:'notes'})
    assert.equal(items.length,1)
    assert.equal(items[0].kind,'note')
    const {excerpt,highlight,length,from,to} = items[0]
    assert.equal(source.slice(from,to),expected)
    assert.equal(excerpt.slice(highlight,highlight+length),expected)
  }
  assert.equal((await index.execute('tasks',{})).items.length,1)
  assert.equal((await index.execute('search',{query:'unindexed-metadata'})).items.length,0)
  const chat = (await index.execute('search',{query:'ky',scope:'chats'})).items[0]
  assert.ok(chat.kind === 'chat')
  const original = readTranscript(transcript)
  assert.equal(chat.conversation,original.id)
  assert.equal(chat.message,'final')
  const body = original.messages.find(message => message.id === chat.message)!.text
  assert.equal(body.slice(chat.from,chat.to),'Ky')
  await index.close()
  assert.deepEqual(await settle(open(),'kY'),all)
})

test('CSV search pages through logical records and highlights the first matching decoded cell', async t => {
  const {write,open} = fixture(t)
  const path = 'Travel/Trips.CSV'
  const row = '2026-03-04;"İ 🦉 Ёлка;\n""Kyoto"" Kyoto";Kyoto\r\n'
  const text = '\ufeffDate;City;Details\r\n' + row + row + '2026-08-03;Nara;Kyoto'
  write(path,text)
  write('Places.csv','City,Country\nKyoto,Japan')
  write('Guide.md','Kyoto')
  write('.space/chats/trip.md',writeTranscript(discussion))
  const index = open()
  const all = searchResult.parse(await settle(index,'kYoTo',6))
  assert.deepEqual(all.items.map(hit => hit.kind),['note','chat','csv','csv','csv','csv'])
  const query = {scope:'csv',query:'KYOTO',limit:2} as const
  const first = searchResult.parse(await index.execute('search',query))
  assert.equal(first.next,2)
  const last = searchResult.parse(await index.execute('search',{...query,cursor:first.next}))
  assert.equal(last.next,undefined)
  const hits = [...first.items,...last.items]
  assert.deepEqual(hits,all.items.slice(2))
  assert.deepEqual(hits.map(hit => {
    assert.equal(hit.kind,'csv')
    assert.equal(hit.excerpt.slice(hit.highlight,hit.highlight+hit.length),'Kyoto')
    return [hit.path,hit.row,hit.column]
  }),[['Places.csv',0,0],[path,0,1],[path,1,1],[path,2,2]])
  assert.equal(hits[1].title,'Trips.CSV')
  assert.equal(hits[1].rev,rev(Buffer.from(text)))
  assert.equal(hits[1].excerpt,'2026-03-04 · İ 🦉 Ёлка;\n"Kyoto" Kyoto · Kyoto')
  for (const term of ['елка','"Kyoto"','ёлка;\n"kyoto"']) {
    const {items} = await index.execute('search',{scope:'csv',query:term})
    assert.equal(items.length,2)
    assert.deepEqual(items.map(hit => hit.kind === 'csv' && hit.column),[1,1])
  }
  for (const term of ['City','Trips','Kyoto Japan','Kyoto,Japan','KyotoJapan'])
    assert.deepEqual((await index.execute('search',{scope:'csv',query:term})).items,[])
  await assert.rejects(index.execute('search',{scope:'csv',query:'Kyoto\0Japan'}))
})

test('CSV coverage isolates skipped tables and follows edits, retries, moves and deletion', async t => {
  const {path,write,open} = fixture(t)
  const file = 'Data/Trips.csv'
  write(file,'City,Details\nKyoto,- [ ] [[Guide]]')
  write('Guide.md','Kyoto')
  write('.space/chats/trip.md',writeTranscript(discussion))
  write('Bad.csv','City,Details\nKyoto')
  write('Binary.csv',Buffer.from([0xff]))
  write('Large.csv','x'.repeat(csvLimit+1))
  write('Wide.csv',','.repeat(1000))
  for (const name of ['.git/Skip.csv','.space/attachments/Skip.csv','.space/chats/Skip.csv','.SPACE/Skip.csv'])
    write(name,'City\nKyoto')
  symlinkSync(path(file),path('Linked.csv'))
  const index = open()
  const {coverage} = await settle(index,'Kyoto',3)
  const skipped = ['Bad.csv','Binary.csv','Large.csv','Wide.csv']
  assert.deepEqual(coverage,{partial:true,indexing:false,indexed:3,total:7,skipped})
  const csv = () => index.execute('search',{scope:'csv',query:'Kyoto'})
  assert.deepEqual((await csv()).coverage,{...coverage,indexed:1,total:5})
  for (const scope of ['notes','chats'] as const) {
    const result = await index.execute('search',{scope,query:'Kyoto'})
    assert.equal(result.items.length,1)
    assert.deepEqual(result.coverage,{partial:false,indexing:false,indexed:1,total:1,skipped:[]})
  }
  for (const result of [await index.execute('links',{}),await index.execute('tasks',{})]) {
    assert.deepEqual(result.items,[])
    assert.equal(result.coverage.partial,false)
    assert.equal(result.coverage.total,1)
  }
  write(file,'City\n"Kyoto')
  index.update([file])
  assert.deepEqual((await csv()).items,[])
  assert.deepEqual((await csv()).coverage.skipped,[...skipped,file].sort())
  for (const name of skipped) write(name,'City\nNara')
  write(file,'City\nNara\nKyoto')
  await index.execute('retryIndex',{})
  assert.equal((await settle(index,'Kyoto',3)).coverage.partial,false)
  const [hit] = (await csv()).items
  assert.equal(hit.kind,'csv')
  assert.equal(hit.row,1)
  renameSync(path(file),path('Moved.csv'))
  index.update([file,'Moved.csv'])
  assert.equal((await csv()).items[0].path,'Moved.csv')
  rmSync(path('Moved.csv'))
  await settle(index,'Kyoto',2)
  assert.equal((await csv()).coverage.total,4)
})

test('incomplete coverage is scoped, retry replaces skipped files and stale content disappears', async t => {
  const {write,open} = fixture(t)
  write('Ok/A.md','- [ ] valid')
  write('Broken.md',Buffer.from([0xff]))
  write('.space/chats/trip.md',writeTranscript(discussion))
  const index = open()
  const result = await settle(index,'valid',1)
  assert.equal(result.coverage.partial,true)
  assert.deepEqual(result.coverage.skipped,['Broken.md'])
  assert.equal((await index.execute('tasks',{folder:'Ok'})).coverage.partial,false)
  assert.equal((await index.execute('search',{scope:'chats',query:'ky'})).coverage.partial,false)
  write('Broken.md','- [ ] valid')
  await index.execute('retryIndex',{})
  assert.equal((await settle(index,'valid',2)).coverage.partial,false)
  write('Ok/A.md','\0')
  assert.deepEqual((await settle(index,'valid',1)).coverage.skipped,['Ok/A.md'])
  assert.equal((await index.execute('tasks',{})).items.length,1)
})

test('a late scan cannot replace a committed edit or an aligned move and link repair', async t => {
  const {root,write} = fixture(t)
  for (let i=0;i<500;i++) write('Bulk/'+i+'.md',('# Title\n\n- [ ] Work\n\n[[Guide]]\n').repeat(4))
  write('Bulk/Z.md','original')
  write('Guide.md','[[Bulk/Z]]')
  const app = await start(root,0)
  t.after(() => app.close())
  const search = async (window:string,query:string) =>
    await app.execute(window,'search',{query},undefined,'test') as SearchResult
  const first = await search('first','original')
  assert.equal(first.coverage.partial,true)
  assert.equal(first.coverage.indexing,true)
  assert.equal((await app.execute('first','read',{path:'Bulk/Z.md'}) as {text:string}).text,'original')
  const text = '- [ ] changed'
  await app.execute('first','editText',{path:'Bulk/Z.md',base:rev(Buffer.from('original')),text},'edit')
  const reload = await search('second','changed')
  assert.ok(reload.coverage.indexed >= first.coverage.indexed)
  assert.equal(reload.items.length,1)
  const move = await app.execute('second','move',{path:'Bulk/Z.md',rev:reload.items[0].rev,to:'Moved.md'},'move') as
    {change:{id:string}}
  assert.equal((await search('second','changed')).items[0].path,'Moved.md')
  assert.equal((await search('second','[[Moved]]')).items[0].path,'Guide.md')
  assert.equal((await search('second','[[Bulk/Z]]')).items.length,0)
  assert.equal((await app.index.execute('tasks',{note:'Moved.md'})).items[0].text,'changed')
  await app.execute('second','undo',{id:move.change.id},'undo')
  assert.equal((await settle(app.index,'original',0)).coverage.partial,false)
  assert.equal((await search('second','changed')).items[0].path,'Bulk/Z.md')
  assert.equal((await search('second','[[Bulk/Z]]')).items[0].path,'Guide.md')
})

test('external replacement, moves, directory substitution, bulk Git checkout and worker restart converge', async t => {
  const {root,path,write,open} = fixture(t)
  for (let i=0;i<100;i++) write('Bulk/'+i+'.md','- [ ] baseline ' + i)
  write('.space/chats/trip.md',writeTranscript(discussion))
  const store = new Store(root)
  const index = open()
  const original = await settle(index,'baseline',100)
  write('temp','- [x] replacement')
  renameSync(path('temp'),path('Bulk/0.md'))
  await settle(index,'replacement',1)
  renameSync(path('Bulk/0.md'),path('.space/Private.md'))
  await settle(index,'replacement',0)
  assert.equal((await index.execute('tasks',{done:true})).items.length,0)
  assert.equal((await index.execute('search',{scope:'chats',query:'Kyoto'})).items.length,1)
  renameSync(path('.space/Private.md'),path('Bulk/0.md'))
  await settle(index,'replacement',1)
  assert.equal((await index.execute('tasks',{done:true})).items.length,1)
  renameSync(path('Bulk'),path('.space/Hidden'))
  symlinkSync(path('.space/Hidden'),path('Bulk'))
  await settle(index,'baseline',0)
  rmSync(path('Bulk'))
  renameSync(path('.space/Hidden'),path('Bulk'))
  for (let i=0;i<100;i++) write('Bulk/'+i+'.md','- [x] newer ' + i)
  await settle(index,'newer',100)
  store.git(['checkout','HEAD','--','Bulk'])
  assert.deepEqual(await settle(index,'baseline',100),original)
  const worker = (index as unknown as {worker:Worker}).worker
  await worker.terminate()
  assert.deepEqual(await settle(index,'baseline',100),original)
  rmSync(path('Bulk'),{recursive:true})
  await settle(index,'baseline',0)
  assert.equal((await index.execute('tasks',{})).items.length,0)
})

test('a fast-forward pull refreshes note text, links and tasks and revokes a stale checkbox', async t => {
  const {root,write} = fixture(t)
  const path = 'List.md'
  write('Osaka.md','Original plan')
  write('Kyoto.md','Revised plan')
  write(path,'- [ ] Book hotel\n\nSee [[Osaka]]')
  const app = await start(root,0)
  t.after(() => app.close())
  const git = (folder:string,...args:string[]) => execFileSync('git',['-C',folder,'-c','core.hooksPath=/dev/null',
    '-c','user.name=Fixture','-c','user.email=test@localhost','-c','commit.gpgSign=false',...args],{encoding:'utf8'}).trim()
  await settle(app.index,'Book hotel',1)
  const [{box,rev:base}] = (await app.index.execute('tasks',{})).items
  const refs = (target:string) => app.execute('window','references',{path:target})
  assert.deepEqual(await refs('Osaka.md'),{references:[path]})
  const upstream = mkdtempSync(join(tmpdir(),'space-notes-upstream-'))
  t.after(() => rmSync(upstream,{recursive:true,force:true}))
  git(upstream,'clone','-q','--no-local',root,'.')
  const revised = '- [ ] Reserve tickets 📅 2027-01-02\n\nSee [[Kyoto]]'
  writeFileSync(join(upstream,path),revised)
  git(upstream,'commit','-qam','Revise travel plans')
  git(root,'pull','--ff-only','-q',upstream,'HEAD')
  const fresh = await settle(app.index,'Reserve tickets',1)
  assert.equal(fresh.items[0].path,path)
  assert.equal(fresh.coverage.partial,false)
  assert.equal((await settle(app.index,'Book hotel',0)).items.length,0)
  assert.equal((await settle(app.index,'[[Kyoto]]',1)).items[0].path,path)
  assert.deepEqual(await refs('Osaka.md'),{references:[]})
  assert.deepEqual(await refs('Kyoto.md'),{references:[path]})
  const {items} = await app.index.execute('tasks',{})
  assert.equal(items.length,1)
  assert.equal(items[0].text,'Reserve tickets')
  assert.equal(items[0].due,'2027-01-02')
  assert.equal(items[0].box,box)
  assert.equal(items[0].rev,fresh.items[0].rev)
  await assert.rejects(app.execute('window','task',{path,box,base,edit:{done:true}},'stale'),/stale|changed/i)
  assert.equal(app.workspace.store.read(path)?.toString(),revised)
  assert.equal(git(root,'rev-parse','HEAD'),git(upstream,'rev-parse','HEAD'))
  assert.equal(git(root,'status','--porcelain'),'')
})
