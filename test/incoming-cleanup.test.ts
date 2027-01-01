import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { crc32 } from 'node:zlib'
import { start } from '../server/http.ts'
import { Workspace } from '../server/workspace.ts'
import type { Turn } from '../server/driver.ts'
import { controller, helpers, local } from './control.ts'
import { connectFixture } from './fixture.ts'

type Item = {path:string,rev:string}
const folder = 'Incoming/Event'
const clear = (turn:Turn,items:Item[],op='cleanup',results:string[]=[]) =>
  turn.call({action:'cleanupIncoming',args:{items,results},requested:true,op}) as Promise<{path:string,status:string}[]>
const mark = (turn:Turn,item:Item) => turn.call({action:'processed',args:{path:item.path,rev:item.rev}})
const copy = (turn:Turn,item:Item,to:string,op='keep') =>
  turn.call({action:'create',op,args:{path:to,from:{path:item.path,rev:item.rev}},requested:true})

// The ID is part of the PNG bytes, so each rejected fixture has a unique Git object.
function pixel(index:number) {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC','base64')
  const tag = Buffer.from('tEXtID\0'+index)
  const length = Buffer.alloc(4), crc = Buffer.alloc(4)
  length.writeUInt32BE(tag.length-4)
  crc.writeUInt32BE(crc32(tag))
  return Buffer.concat([png.subarray(0,-12),length,tag,crc,png.subarray(-12)])
}

test('300 temporary files, a skill, 30 verified copies and an independent gallery after cleanup',async t => {
  const temp = mkdtempSync(join(tmpdir(),'space-gallery-'))
  const root = join(temp,'workspace'), clone = join(temp,'clone')
  mkdirSync(join(root,folder),{recursive:true})
  const skill = '.space/skills/event/SKILL.md'
  mkdirSync(join(root,'.space/skills/event'),{recursive:true})
  writeFileSync(join(root,skill),'# Event\nClear processed temporary copies when the gallery is saved.')
  const names = Array.from({length:300},(_,i) => folder+'/source-'+String(i).padStart(3,'0')+'.png')
  names.forEach((name,i) => writeFileSync(join(root,name),pixel(i)))
  const gallery = 'Birthday/Gallery.md'
  const album = Array.from({length:30},(_,i) => 'Photos/'+i+'.png')
  let failure:unknown
  const app = await start(root,0,{connect:connectFixture,async run(turn) {
    try {
      const loaded = await turn.call({action:'read',args:{path:skill}}) as {text:string}
      assert.match(loaded.text,/Clear processed/)
      const items:Item[] = []
      let cursor:unknown
      do {
        const page = await turn.call({action:'files',args:{inventory:true,folder,cursor,limit:40}}) as {items:Item[],next:unknown}
        items.push(...page.items.map(({path,rev})=>({path,rev})))
        cursor = page.next
      } while (cursor)
      assert.deepEqual(items.map(i=>i.path),names)
      for (const [i,{path,rev}] of items.entries()) {
        const range = await turn.call({action:'read',args:{path,rev,as:'bytes'}}) as {base64:string,next?:number}
        assert.deepEqual(Buffer.from(range.base64,'base64'),pixel(i))
        assert.equal(range.next,undefined)
      }
      for (let i=0;i<items.length;i+=75) {
        const group = items.slice(i,i+75)
        const results = await turn.call({action:'batch',args:{items:group.map(args=>({action:'processed',args}))}})
        assert.deepEqual(results,group.map(result=>({op:undefined,result})))
      }
      for (const [i,name] of album.entries()) await copy(turn,items[i*10],'Birthday/'+name,'select-'+i)
      const text = album.map(name=>'![Photo]('+name+')').join('\n')
      const args = {path:gallery,from:{text}}
      await turn.call({action:'create',args,op:'gallery',requested:true})
      for (let i=0;i<300;i+=100) {
        const result = await clear(turn,items.slice(i,i+100),'clear-'+i,[gallery])
        assert.equal(result.length,100)
        assert.ok(result.every(row=>row.status==='removed'))
      }
      turn.completed('Saved 30 photos and cleared 300 processed copies.',{id:'summary',phase:'final_answer'})
    } catch (error) { failure = error; throw error }
  }})
  t.after(async () => {await app.close();rmSync(temp,{recursive:true,force:true})})
  const {agent,job} = helpers(app,()=> 'original')
  await agent({action:'connect'})
  await agent({action:'send',conversation:'event',id:'birthday',text:'Make a gallery using my Event skill.',context:{timezone:'UTC'}})
  await t.waitFor(async () => assert.notEqual((await job('birthday')).status,'running'),{timeout:90_000})
  if (failure) throw failure
  assert.equal((await job('birthday')).status,'done')
  assert.deepEqual(readdirSync(join(root,folder)),[])
  assert.equal(app.workspace.store.localIncoming('birthday'),null)
  assert.equal(app.workspace.history.rows().filter(row=>row.assignment==='birthday').length,31)
  const git=(...args:string[])=>app.workspace.store.git(args).toString()
  assert.doesNotMatch(git('log','--format=%B','--all'),/source-\d+\.png|Incoming\/Event/)
  assert.doesNotMatch(git('rev-list','--objects','--all'),/ Incoming\//)
  const ids = new Set(git('rev-list','--objects','--all').trim().split('\n').map(l=>l.split(' ')[0]))
  const algorithm = git('rev-parse','--show-object-format').trim()
  for (const [i,name] of names.entries()) {
    const bytes = pixel(i)
    const hash = createHash(algorithm).update('blob '+bytes.length+'\0').update(bytes).digest('hex')
    assert.equal(ids.has(hash),i%10===0,name)
  }
  assert.equal(git('rev-list','--objects','--all').split('\n').filter(l=>l.endsWith('.png')).length,30)
  execFileSync('git',['clone','-q','--no-local',root,clone])
  assert.ok(!existsSync(join(clone,'Incoming')))
  for (const [i,name] of album.entries()) {
    assert.ok(readFileSync(join(clone,gallery),'utf8').includes('('+name+')'))
    assert.deepEqual(readFileSync(join(clone,'Birthday',name)),pixel(i*10))
  }
  const reopened = new Workspace(clone)
  assert.equal(reopened.history.members('birthday',false).length,31)
  assert.deepEqual(readdirSync(join(clone,'Incoming')),[])
  const actor = {window:'test'}
  let result = reopened.execute('undoGroup',{assignment:'birthday'},'undo',actor) as {token?:string}
  while (result.token) result = reopened.execute('confirm',{token:result.token},undefined,actor) as {token?:string}
  assert.ok(!existsSync(join(clone,gallery)))
  assert.ok(album.every(name=>!existsSync(join(clone,'Birthday',name))))
  assert.deepEqual(readdirSync(join(clone,'Incoming')),[])
  reopened.execute('redoGroup',{assignment:'birthday'},'redo',actor)
  for (const [i,name] of album.entries()) {
    assert.ok(readFileSync(join(clone,gallery),'utf8').includes('('+name+')'))
    assert.deepEqual(readFileSync(join(clone,'Birthday',name)),pixel(i*10))
  }
})

test('a completed gallery without a cleanup instruction leaves all temporary inputs in place',async t => {
  const root = mkdtempSync(join(tmpdir(),'space-keep-'))
  const source = folder+'/one.png'
  mkdirSync(join(root,folder),{recursive:true})
  writeFileSync(join(root,source),pixel(1))
  writeFileSync(join(root,folder,'two.png'),pixel(2))
  const app = await start(root,0,{connect:connectFixture,async run(turn) {
    const page = await turn.call({action:'files',args:{inventory:true,folder}}) as {items:Item[]}
    for (const item of page.items) await mark(turn,item)
    await copy(turn,page.items[0],'Saved.png')
    await turn.call({action:'create',args:{path:'Gallery.md',from:{text:'![One](Saved.png)'}},op:'gallery'})
    turn.completed('Saved one photo.',{id:'summary',phase:'final_answer'})
  }})
  t.after(async () => {await app.close();rmSync(root,{recursive:true,force:true})})
  const {agent,job} = helpers(app,()=> 'original')
  await agent({action:'connect'})
  await agent({action:'send',conversation:'event',id:'keep',text:'Create a gallery.',context:{timezone:'UTC'}})
  await t.waitFor(async () => assert.equal((await job('keep')).status,'done'))
  assert.equal(app.workspace.store.localIncoming('keep'),null)
  assert.deepEqual(readFileSync(join(root,'Saved.png')),pixel(1))
  assert.deepEqual(readFileSync(join(root,source)),pixel(1))
  assert.deepEqual(readFileSync(join(root,folder,'two.png')),pixel(2))
})

test('temporary progress stays local, survives restart and never approves unprocessed or replaced entries',async t => {
  const path = folder+'/private.md', original = 'private text'
  const {root,app,control,call,agent,put,job} = await local(t,{[path]:original,'Ordinary.md':'normal'})
  await agent({action:'connect'})
  await agent({action:'send',id:'test',conversation:'review',text:'Read the copies.',context:{
    timezone:'UTC',path,quote:{path,text:original},selection:original,mentions:[path]
  }})
  assert.doesNotMatch(control.turn.prompt,/private.md|private text/)
  const item = {path,rev:app.workspace.store.revision(path)}
  assert.equal((await call('document',item) as {text:string}).text,original)
  await assert.rejects(call('pin',{path}))
  await assert.rejects(call('cleanupIncoming',{items:[item],results:[]},'missing-flag'),/requested/)
  assert.equal((await clear(control.turn,[item],'early'))[0].status,'unprocessed')
  await mark(control.turn,item)
  await assert.rejects(app.execute('local','create',{path:'Private.md',from:item},'spoof'))
  await assert.rejects(app.execute('local','cleanupIncoming',{items:[item],results:[]},'spoof'))
  await assert.rejects(clear(control.turn,[{...item,path:'Ordinary.md'}]))
  await assert.rejects(clear(control.turn,[{...item,path:'Incoming/../Ordinary.md'}]))
  assert.equal(readFileSync(join(root,path),'utf8'),original)
  const {attempt} = await job('test')
  await agent({action:'stop',id:'test',attempt})
  const {store} = app.workspace
  const chat = store.git(['log','-p','--all']).toString()
  assert.ok(!chat.includes(item.rev))
  assert.doesNotMatch(chat,/private.md|private text/)
  await app.close()
  const next = controller(), restarted = await start(root,0,next.driver)
  try {
    const resume = helpers(restarted,()=> 'local')
    await resume.agent({action:'connect'})
    await resume.agent({action:'retry',id:'test',attempt})
    const {turn} = next
    const list = await turn.call({action:'files',args:{inventory:true,folder}}) as {items:{processed:boolean}[]}
    assert.ok(list.items[0].processed)
    assert.equal(JSON.parse(turn.prompt).incoming.processed,1)
    put(folder+'/another',original)
    renameSync(join(root,folder,'another'),join(root,path))
    assert.equal((await clear(turn,[item]))[0].status,'changed')
    const replacement = {path,rev:store.revision(path)}
    await mark(turn,replacement)
    assert.equal((await clear(turn,[replacement],'second'))[0].status,'removed')
    put(path,original)
    const replay = await clear(turn,[replacement],'second')
    assert.equal(replay[0].status,'removed')
    assert.equal(readFileSync(join(root,path),'utf8'),original)
    await assert.rejects(clear(turn,[item],'second'),/Operation ID/)
  } finally { await restarted.close() }
})

test('cleanup verifies the whole result and protects unsaved inputs and aliases',async t => {
  const path = folder+'/one', other = folder+'/two', to = 'Album/one', gallery = 'Album/Gallery.md'
  const {root,app,control,send,call,put} = await local(t,{[path]:'keep',[other]:'reject','Taken':'user'})
  await send('review')
  const {turn} = control
  const items = [path,other].map(path=>({path,rev:app.workspace.store.revision(path)}))
  for (const item of items) await mark(turn,item)
  await assert.rejects(copy(turn,items[0],'Taken'))
  assert.equal((await clear(turn,[items[0]],'unsaved'))[0].status,'unsaved')
  await copy(turn,items[0],to,'keep-new')
  assert.equal((await clear(turn,[items[0]],'still-pending'))[0].status,'unsaved')
  await call('move',{path:'Taken',rev:app.workspace.store.revision('Taken'),to:'Original'},'free')
  await copy(turn,items[0],'Taken','keep-retry')
  await assert.rejects(call('replace',{path:gallery,rev:'0'.repeat(64),from:{text:'incomplete'}},'fail'))
  await assert.rejects(clear(turn,items,'missing',[gallery]),/Expected/)
  await call('create',{path:gallery,from:{text:'[one](one)'}},'gallery')
  put(to,'different')
  await assert.rejects(clear(turn,items,'changed',[gallery]),/Expected/)
  put(to,'keep')
  put(gallery,'different result')
  await assert.rejects(clear(turn,items,'edited',[gallery]),/Expected/)
  assert.ok(items.every(item=>existsSync(join(root,item.path))))
  linkSync(join(root,path),join(root,'extra'))
  rmSync(join(root,other))
  symlinkSync(join(root,'Original'),join(root,other))
  assert.deepEqual((await clear(turn,items)).map(i=>i.status),['changed','changed'])
  assert.equal(readFileSync(join(root,'Original'),'utf8'),'user')
  assert.ok(existsSync(join(root,path)))
})

test('stop revokes remaining cleanup and a retry protects new arrivals',async t => {
  const paths = Array.from({length:16},(_,i)=>folder+'/'+i)
  const {app,control,send,agent,job,root,put} = await local(t,Object.fromEntries(paths.map(path=>[path,'copy'])))
  await send('stop')
  const items = paths.map(path=>({path,rev:app.workspace.store.revision(path)}))
  for (const item of items) await mark(control.turn,item)
  const {attempt} = await job('stop')
  const pending = clear(control.turn,items)
  await agent({action:'stop',id:'stop',attempt})
  await assert.rejects(pending,/attempt|active/)
  const count = readdirSync(join(root,folder)).length
  assert.ok(count > 0 && count < items.length)
  put(paths[0],'new')
  await agent({action:'retry',id:'stop',attempt})
  assert.equal((await clear(control.turn,items)).length,items.length)
  assert.deepEqual(readdirSync(join(root,folder)),['0'])
  assert.equal(readFileSync(join(root,paths[0]),'utf8'),'new')
})

test('cleanup verifies every destination on disk and in HEAD, including earlier copies of the same input',async t => {
  const path = folder+'/one', gallery = 'Gallery.md'
  const {root,put,app,control,send,call} = await local(t,{[path]:'old',Taken:'collision'})
  await send('outputs')
  const {turn} = control, {store} = app.workspace
  const old = {path,rev:store.revision(path)}
  put(path,'current')
  await assert.rejects(copy(turn,old,'First'))
  assert.equal((await clear(turn,[old],'stale'))[0].status,'unprocessed')
  const item = {path,rev:store.revision(path)}
  await mark(turn,item)
  await copy(turn,item,'First','one')
  await call('create',{path:gallery,from:{text:'[one](First)'}},'gallery')
  await assert.rejects(copy(turn,item,'Taken','two'))
  await assert.rejects(clear(turn,[item],'failed',[gallery]),/Expected all selected/)
  await copy(turn,item,'First','one')
  await assert.rejects(clear(turn,[item],'replayed',[gallery]),/Expected all selected/)
  await copy(turn,item,'Second','other')
  await assert.rejects(clear(turn,[item],'other-destination',[gallery]),/Expected all selected/)
  await call('move',{path:'Taken',to:'Original',rev:store.revision('Taken')},'free')
  await copy(turn,item,'Taken','retry-two')
  put('First','edited')
  await assert.rejects(clear(turn,[item],'edited',[gallery]),/Expected all selected/)
  put('First','current')
  store.observe()
  for (const target of ['First',gallery]) {
    const git = (...args:string[])=>execFileSync('git',args,{cwd:root})
    const commit = ()=>git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','External')
    git('rm','--cached','--',target)
    commit()
    store.observe()
    await assert.rejects(clear(turn,[item],'missing',[gallery]),/Expected/)
    assert.equal(readFileSync(join(root,path),'utf8'),'current')
    git('add','--',target)
    commit()
    store.observe()
  }
  assert.equal((await clear(turn,[item],'success',[gallery]))[0].status,'removed')
})

test('independent cleanup rechecks saved copies after yielding',async t => {
  const paths = Array.from({length:11},(_,i)=>folder+'/'+i)
  const {put,root,app,control,send} = await local(t,Object.fromEntries(paths.map(path=>[path,'copy'])))
  await send('independent')
  const items = paths.map(path=>({path,rev:app.workspace.store.revision(path)}))
  for (const item of items) await mark(control.turn,item)
  await copy(control.turn,items[10],'Saved')
  const pending = clear(control.turn,items)
  put('Saved','different')
  assert.equal((await pending)[10].status,'unsaved')
  assert.equal(readFileSync(join(root,paths[10]),'utf8'),'copy')
})

test('a directory moved out of Incoming while recording the claim remains untouched',async t => {
  const path = folder+'/one'
  const {root,app,control,send} = await local(t,{[path]:'copy'})
  await send('moved')
  const {store} = app.workspace, persist = store.localIncoming.bind(store)
  const item = {path,rev:store.revision(path)}
  await mark(control.turn,item)
  store.localIncoming = (id,data) => {
    const result = persist(id,data)
    if (data && JSON.parse(data.toString()).claim) renameSync(join(root,folder),join(root,'Kept'))
    return result
  }
  assert.equal((await clear(control.turn,[item]))[0].status,'changed')
  assert.equal(readFileSync(join(root,'Kept/one'),'utf8'),'copy')
})

test('retry restores an interrupted claim and never overwrites a new arrival',async t => {
  const path = folder+'/one', id = 'interrupted', op = 'clear'
  const {root,app,control,send,agent,job,put} = await local(t,{[path]:'old'})
  await send(id)
  const {store} = app.workspace, {attempt} = await job(id)
  const item = {path,rev:store.revision(path)}
  await mark(control.turn,item)
  await agent({action:'stop',id,attempt})
  const token = randomUUID(), held = join(root,'.space/pending/cleanup-'+token)
  const state = JSON.parse(store.localIncoming(id)!.toString())
  const hash = createHash('sha256').update(JSON.stringify({items:[item],results:[]})).digest('hex')
  state.cleanups.push({op,hash,items:[]})
  state.claim = {op,path,token}
  store.localIncoming(id,Buffer.from(JSON.stringify(state)))
  renameSync(join(root,path),held)
  put(path,'new')
  await agent({action:'retry',id,attempt})
  assert.equal((await job(id)).status,'failed')
  assert.match((await job(id)).progress,/Incoming cleanup interrupted/)
  assert.equal(readFileSync(join(root,path),'utf8'),'new')
  assert.equal(readFileSync(held,'utf8'),'old')
  renameSync(join(root,path),join(root,folder,'new'))
  await agent({action:'retry',id,attempt:(await job(id)).attempt})
  assert.equal((await clear(control.turn,[item],op))[0].status,'changed')
  assert.equal(readFileSync(join(root,path),'utf8'),'old')
  assert.ok(!existsSync(held))
})

test('cleanup and ordinary mutations cannot reuse each other’s operation IDs',async t => {
  const path = folder+'/one'
  const {app,control,send,call} = await local(t,{[path]:'copy'})
  await send('distinct')
  const item = {path,rev:app.workspace.store.revision(path)}
  await mark(control.turn,item)
  const op = 'copy-'+item.rev
  await copy(control.turn,item,'Saved',op)
  await copy(control.turn,item,'Saved',op)
  assert.ok(!app.workspace.store.git(['log','--format=%B','--all']).includes(item.rev))
  await assert.rejects(clear(control.turn,[item],op),/Operation ID/)
  assert.equal((await clear(control.turn,[item]))[0].status,'removed')
  await assert.rejects(call('create',{path:'New.md',from:{text:'Hi'}},'cleanup'),/Operation ID/)
})

test('interruption after copy publication can be reconciled without repeating the copy',async t => {
  const path = folder+'/one', id = 'receipt'
  const {app,control,send} = await local(t,{[path]:'copy'})
  await send(id)
  const {store} = app.workspace, persist = store.localIncoming.bind(store)
  const item = {path,rev:store.revision(path)}
  await mark(control.turn,item)
  store.localIncoming = (key,data) => {
    if (data && JSON.parse(data.toString()).saves[0]?.change) throw Error('interrupted')
    return persist(key,data)
  }
  await assert.rejects(copy(control.turn,item,'Saved'),/interrupted/)
  store.localIncoming = persist
  assert.equal(store.read('Saved')?.toString(),'copy')
  assert.equal((await clear(control.turn,[item]))[0].status,'removed')
})

test('a file staged while recording a claim survives cleanup',async t => {
  const path = folder+'/one'
  const {root,app,control,send} = await local(t,{[path]:'copy'})
  await send('staged')
  const {store} = app.workspace, persist = store.localIncoming.bind(store)
  const item = {path,rev:store.revision(path)}
  await mark(control.turn,item)
  store.localIncoming = (id,data) => {
    const result = persist(id,data)
    if (data && JSON.parse(data.toString()).claim) store.git(['add','-f','--',path])
    return result
  }
  assert.notEqual((await clear(control.turn,[item]))[0].status,'removed')
  assert.equal(readFileSync(join(root,path),'utf8'),'copy')
})

test('losing an output while journaling a claim preserves the entire shared input set',async t => {
  const paths = [folder+'/one',folder+'/two']
  const {root,app,control,send,call} = await local(t,Object.fromEntries(paths.map(path=>[path,'copy'])))
  await send('during')
  const {store} = app.workspace, persist = store.localIncoming.bind(store)
  const items = paths.map(path=>({path,rev:store.revision(path)}))
  for (const item of items) await mark(control.turn,item)
  await copy(control.turn,items[0],'Saved')
  await call('create',{path:'Gallery.md',from:{text:'[One](Saved)'}},'gallery')
  store.localIncoming = (id,data) => {
    const result = persist(id,data)
    if (data && JSON.parse(data.toString()).claim) rmSync(join(root,'Saved'),{force:true})
    return result
  }
  const result = await clear(control.turn,items,'clear',['Gallery.md'])
  assert.deepEqual(result.map(item=>item.status),['unsaved','unsaved'])
  assert.ok(paths.every(path=>existsSync(join(root,path))))
})

test('shared cleanup verifies copies from the assignment history after retry in a fresh clone',async t => {
  const path = folder+'/one'
  const {root,app,control,agent,send,job,call} = await local(t,{[path]:'copy'})
  await send('travel','event')
  const item = {path,rev:app.workspace.store.revision(path)}
  await mark(control.turn,item)
  await copy(control.turn,item,'Saved')
  await call('create',{path:'Gallery.md',from:{text:'[One](Saved)'}},'gallery')
  const {attempt} = await job('travel')
  await agent({action:'stop',id:'travel',attempt})
  const clone = mkdtempSync(join(tmpdir(),'space-travel-'))
  execFileSync('git',['clone','-q','--no-local',root,clone])
  const next = controller(), restarted = await start(clone,0,next.driver)
  t.after(async () => {await restarted.close();rmSync(clone,{recursive:true,force:true})})
  const {store} = restarted.workspace
  assert.equal(store.localIncoming('travel'),null)
  mkdirSync(join(clone,folder),{recursive:true})
  writeFileSync(join(clone,path),'copy')
  rmSync(join(clone,'Saved'))
  store.observe()
  const resume = helpers(restarted,()=> 'local')
  await resume.agent({action:'connect'})
  await resume.agent({action:'retry',id:'travel',attempt})
  const fresh = {path,rev:store.revision(path)}
  await mark(next.turn,fresh)
  await assert.rejects(clear(next.turn,[fresh],'clear',['Gallery.md']),/Expected all selected/)
  assert.equal(readFileSync(join(clone,path),'utf8'),'copy')
})
