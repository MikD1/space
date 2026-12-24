import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { WebSocket } from 'ws'
import { serializeMetadata, type CustomView, type LoadedSource } from '../shared/views.ts'
import type { Result, Snapshot } from '../shared/api.ts'
import { Workspace } from '../server/workspace.ts'
import { start } from '../server/http.ts'

function folder(t:TestContext) {
  const root = mkdtempSync(join(tmpdir(),'space-views-'))
  t.after(() => rmSync(root,{recursive:true,force:true}))
  return root
}

const path = 'Library.md'
const body = '# Library\n![Cover](cover.png)'
const implementation = 'library'
const source = {api:1,html:'<div id="shelf"></div>',css:'body { color: black }',js:'render()'}
const options = {source:path,filter:'All',sort:'Title'}
const a = 'All.view.md', b = 'Unread.view.md'
function open(root:string) {
  const app = new Workspace(root)
  const call = <T>(action:string,args:object={}) => app.execute(action,args,randomUUID(),{window:'test'}) as T
  function commit(action:string,args:object) {
    const result = call<Result>(action,args)
    assert.ok('change' in result)
    return result.change
  }
  const save = (path:string,filter:string) =>
    commit('saveCustom',{path,implementation,source,settings:{...options,filter}})
  function remove(path:string) {
    const ask = call<Result>('delete',{path,base:app.store.revision(path)})
    assert.ok('token' in ask)
    return commit('confirm',{token:ask.token})
  }
  return {
    app,call,commit,save,remove,
    views: () => call<{implementation:string,name:string}[]>('views'),
    resolve: (id = implementation) => call<CustomView>('resolveView',{implementation:id}),
    load: () => call<LoadedSource>('loadSource',{implementation}),
    read: (path:string) => call<CustomView>('readView',{path})
  }
}

test('one entry keeps the original settings through code edits, deleting both files, moves and restart',t => {
  const root = folder(t), w = open(root)
  const note = 'Books/List.md'
  const settings = {source:note,folder:'Books',sources:[note],filter:'All'}
  w.commit('save',{path:note,base:'absent',text:'- [ ] Example'})
  w.commit('saveCustom',{path:a,implementation,source,settings})
  w.commit('saveCustom',{path:b,implementation,settings:{...settings,filter:'Unread'}})
  const original = {name:'All',implementation,settings}
  const code = w.commit('updateSource',{implementation,base:w.load().rev,source:{...source,js:'next()'}})
  assert.deepEqual(w.resolve(),original)
  assert.equal(w.resolve().source,undefined)
  w.commit('undo',{id:code.id})
  w.commit('move',{path:a,base:w.app.store.revision(a),to:'New name.view.md'})
  w.remove('New name.view.md')
  assert.deepEqual(w.resolve(),original)
  const deleted = w.remove(b)
  const tabs = {targets:['view:library','view:overview','tasks'],active:0}
  w.call('saveTabs',tabs)
  assert.throws(() => w.call('saveTabs',{targets:['view:../outside'],active:0}))
  assert.throws(() => w.call('saveTabs',{targets:['view:tasks'],active:0}))
  const move = w.commit('move',{path:'Books',base:'dir',to:'Reading'})
  assert.deepEqual(w.resolve().settings,{source:'Reading/List.md',folder:'Reading',sources:['Reading/List.md'],filter:'All'})
  const restarted = open(root)
  assert.deepEqual(restarted.call<Snapshot>('snapshot').tabs,tabs)
  assert.deepEqual(restarted.views().filter(v => v.implementation === implementation),[{implementation,name:'All'}])
  assert.deepEqual(restarted.load().variants,[])
  assert.equal(restarted.resolve().settings.folder,'Reading')
  restarted.commit('undo',{id:move.id})
  assert.deepEqual(restarted.resolve(),original)
  restarted.commit('saveCustom',{path:a,implementation,settings:restarted.resolve().settings})
  restarted.commit('undo',{id:deleted.id})
  assert.equal(restarted.read(b).settings.filter,'Unread')
  assert.deepEqual(restarted.read(a),original)
  assert.equal(restarted.load().js,source.js)
})

test('bundled views stay read-only until first save and keep original settings independently of filters',t => {
  const root = folder(t), w = open(root)
  const entries = [
    {implementation:'tasks',name:'Tasks'},
    {implementation:'overview',name:'Task overview'},
    {implementation:'bookshelf',name:'Bookshelf'},
    {implementation:'graph',name:'Knowledge Graph'}
  ]
  assert.deepEqual(w.views(),entries)
  assert.ok(w.resolve('overview').source?.js)
  assert.ok(w.resolve('graph').source?.js)
  const shelf = w.resolve('bookshelf')
  assert.ok(shelf.source?.js)
  for (const id of ['bookshelf','Bookshelf','overview','graph','Graph'])
    assert.throws(() => w.commit('saveCustom',{path:a,implementation:id,source,settings:{}}),/implementation ID/)
  assert.equal(w.app.store.read('.space/views'),null)
  assert.deepEqual(w.app.history.rows(),[])
  w.commit('save',{path:'Books/Reading List.md',base:'absent',text:'- [ ] Example'})
  w.commit('saveCustom',{path:a,implementation:'bookshelf',settings:{source:'Other.md',filter:'Unread'}})
  assert.deepEqual(w.views(),entries)
  assert.deepEqual(w.resolve('bookshelf'),{...entries[2],settings:shelf.settings})
  w.remove(a)
  w.commit('move',{path:'Books',base:'dir',to:'Library'})
  assert.deepEqual(open(root).resolve('bookshelf').settings,{...shelf.settings,source:'Library/Reading List.md'})
})

test('malformed definitions cannot disable unrelated views, execute as valid code or be overwritten by moves',t => {
  const root = folder(t)
  mkdirSync(join(root,'.space/views/bad'),{recursive:true})
  writeFileSync(join(root,'.space/views/bad/api.md'),Buffer.from([255]))
  writeFileSync(join(root,path),body)
  const w = open(root)
  w.save(a,'All')
  const api = '.space/views/library/api.md'
  assert.throws(() => w.resolve('bad'),/api\.md/)
  assert.equal(w.views().find(v => v.implementation === implementation)?.name,'All')
  assert.throws(() => w.commit('move',{path:api,base:w.app.store.revision(api),to:'Notes.md'}))
  assert.throws(() => w.commit('move',{path,base:w.app.store.revision(path),to:'.space/views/fake/api.md'}))
  w.commit('move',{path,base:w.app.store.revision(path),to:'Note.md'})
  assert.equal(w.resolve().settings.source,'Note.md')
  for (const invalid of ['- API: 1\n',serializeMetadata({name:'Other',implementation:'other',settings:{}}),
    '# Library\n- View: library\n- Settings: []\n- API: 1\n']) {
    writeFileSync(join(root,api),invalid)
    assert.throws(() => w.resolve(),/api\.md/)
    assert.throws(() => w.load(),/api\.md/)
    assert.equal(w.views().find(v => v.implementation === implementation)?.name,implementation)
    assert.deepEqual(w.read(a).settings,{...options,source:'Note.md'})
  }
})

test('first save is atomic. Shared code is tracked once, independent settings and later users survive undo', t => {
  const root = folder(t)
  writeFileSync(join(root,path),body)
  const w = open(root)
  const initial = w.save(a,'All')
  assert.equal(w.app.history.rows().length,1)
  assert.equal(initial.paths.length,5)
  const second = w.save(b,'Unread')
  assert.deepEqual(second.paths,[b])
  const latest = w.load()
  assert.deepEqual(latest.variants,[a,b])
  const change = w.commit('updateSource',{implementation,base:latest.rev,source:{...source,js:'sortByAuthor()'}})
  assert.deepEqual(change.paths,['.space/views/library/view.js'])
  assert.deepEqual(change.variants,[a,b])
  assert.equal(w.load().js,'sortByAuthor()')
  assert.throws(() => w.save('Stale.view.md','All'),/exists/)
  assert.throws(() => w.commit('updateSource',{implementation,base:latest.rev,source}),/changed/)
  w.commit('undo',{id:change.id})
  assert.equal(w.load().js,source.js)
  const preview = w.call<Result>('undo',{id:initial.id})
  assert.ok('token' in preview)
  assert.deepEqual(preview.targets.map(x => x.path),[a])
  w.commit('confirm',{token:preview.token})
  assert.equal(w.app.store.read(a),null)
  assert.deepEqual(w.load().variants,[b])
  w.commit('updateSource',{implementation,base:w.load().rev,source:{...source,css:'body { color: red }'}})
  w.commit('redo',{id:initial.id})
  assert.equal(w.load().css,'body { color: red }')
  assert.equal(w.read(a).settings.filter,'All')
  assert.equal(w.read(b).settings.filter,'Unread')
  assert.equal(String(w.app.store.read(path)),body)
})

test('custom variants follow sources and copy without an absolute path. Missing or incompatible code leaves settings readable', t => {
  const root = folder(t)
  writeFileSync(join(root,path),body)
  const w = open(root)
  w.save(a,'All')
  w.commit('move',{path,base:w.app.store.revision(path),to:'Books/Reading.md'})
  assert.equal(w.read(a).settings.source,'Books/Reading.md')
  w.commit('move',{path:a,base:w.app.store.revision(a),to:'Books/Shelf.view.md'})
  const saved = 'Books/Shelf.view.md'
  assert.equal(w.read(saved).name,'Shelf')
  w.call('saveTabs',{targets:[saved],active:0})
  const copy = folder(t)
  cpSync(root,copy,{recursive:true})
  const reopened = open(copy)
  assert.deepEqual(reopened.call<Snapshot>('snapshot').tabs,{targets:[saved],active:0})
  assert.equal(reopened.load().js,source.js)
  assert.equal(reopened.read(saved).implementation,implementation)
  writeFileSync(join(copy,'.space/views/library/api.md'),'- API: 22\n')
  assert.throws(() => reopened.load(),/Unsupported Space API version/)
  rmSync(join(copy,'.space/views/library'),{recursive:true})
  assert.throws(() => reopened.load(),/index.html/)
  assert.equal(reopened.read(saved).settings.source,'Books/Reading.md')
  assert.equal(String(reopened.app.store.read('Books/Reading.md')),body.replace('Library','Reading'))
})

test('invalid IDs and failed source storage create no variant. Images require a verified source', t => {
  const root = folder(t)
  writeFileSync(join(root,path),body)
  writeFileSync(join(root,'cover.png'),Buffer.from([1,2]))
  writeFileSync(join(root,'other.png'),Buffer.from([2,3]))
  mkdirSync(join(root,'.SPACE','Hidden'),{recursive:true})
  writeFileSync(join(root,'.SPACE','Hidden','Private.md'),'')
  writeFileSync(join(root,'.gitignore'),'.space/views/')
  const w = open(root)
  for (const id of ['../other','tasks','history','.git','a/b']) {
    assert.throws(() => w.call('saveCustom',{path:a,implementation:id,source,settings:{}}))
    assert.throws(() => w.call('loadSource',{implementation:id}))
  }
  assert.throws(() => w.save(a,'All'),/ignored/)
  assert.equal(w.app.store.read(a),null)
  assert.deepEqual(w.call('sources'),{notes:[path],folders:[]})
  const image = w.call<{mime:string,base64:string}>('attachment',{path:'cover.png',note:path})
  assert.equal(image.mime,'image/png')
  assert.equal(image.base64,'AQI=')
  assert.throws(() => w.call('attachment',{path:'other.png',note:path}))
  assert.throws(() => w.call('attachment',{path:'cover.png',note:'.space/settings.json'}))
  assert.equal(w.app.history.rows().length,0)
})

test('active attempt invokes exactly one published operation. Revocation cancels stale deletion approval', async t => {
  const root = folder(t)
  writeFileSync(join(root,path),body)
  const app = await start(root,0)
  t.after(() => app.close())
  const sessionReply = await fetch(app.url + '/api/session',{
    method:'POST', headers:{Origin:app.url,'Content-Type':'application/json'},body:'{}'
  })
  const {window,session} = await sessionReply.json()
  const ws = new WebSocket(app.url.replace('http:', 'ws:') + '/events?' + new URLSearchParams({window,session}),{origin:app.url})
  await once(ws,'message')
  const instance = randomUUID()
  const release = app.activateAttempt('job','try',window)
  async function publish(action:string,args:object,revision:number) {
    const custom = {instance,implementation,settings:{},selection:null,filters:{},
      actions:[{action,args,name:'choose',description:'Choose this book'}]}
    ws.send(JSON.stringify({type:'state',state:{revision,custom}}))
    const ping = once(ws,'pong')
    ws.ping()
    await ping
    return {name:'choose',instance,args,revision}
  }
  const invoke = (request:object,attempt='try') => app.execute(window,'invokeView',request,randomUUID(),'job',attempt)
  const request = await publish('save',{path,base:app.workspace.store.revision(path),text:'Changed'},1)
  await assert.rejects(app.execute(window,'invokeView',request,randomUUID()),/assignment/)
  await assert.rejects(invoke(request,'wrong'),/attempt/)
  await assert.rejects(invoke({...request,instance:'another'}),/instance/)
  await assert.rejects(invoke({...request,args:{...request.args,text:'Other'}}),/changed/)
  await assert.rejects(invoke({...request,revision:0}),/unavailable/)
  assert.equal(app.workspace.history.rows().length,0)
  await invoke(request)
  await assert.rejects(invoke(request),/already invoked/)
  const row = app.workspace.history.rows()[0]
  assert.equal(row.origin,'Codex')
  assert.equal(row.assignment,'job')
  const deletion = await publish('delete',{path,base:app.workspace.store.revision(path)},2)
  const stale = await invoke(deletion) as {token:string}
  ws.send(JSON.stringify({type:'state',state:{revision:3}}))
  const pong = once(ws,'pong')
  ws.ping()
  await pong
  await assert.rejects(app.execute(window,'confirm',{token:stale.token}),/unavailable/)
  const fresh = await publish('delete',{path,base:app.workspace.store.revision(path)},4)
  const {token} = await invoke(fresh) as {token:string}
  release()
  await assert.rejects(app.execute(window,'confirm',{token}),/unavailable/)
  await assert.rejects(invoke(deletion),/attempt/)
  assert.equal(String(app.workspace.store.read(path)),'Changed')
  assert.equal(app.workspace.history.rows().length,1)
  ws.close()
})

test('observed code changes identify variants at the time of the edit, without executing the source', t => {
  const root = folder(t), w = open(root)
  w.save(a,'All')
  writeFileSync(join(root,'.space/views/library/view.js'),'throw Error("Do not execute")')
  w.app.poll()
  const changed = w.app.history.rows().find(row => row.origin === 'External')!
  assert.deepEqual(changed.variants,[a])
  w.commit('saveCustom',{path:b,implementation,settings:options})
  const reopened = open(root)
  assert.deepEqual(reopened.app.history.rows().find(row => row.id === changed.id)?.variants,[a])
  reopened.commit('undo',{id:changed.id})
  assert.equal(reopened.load().js,source.js)
})

test('undo of the sole custom view removes its untouched code after confirmation. Redo restores both', t => {
  const root = folder(t), w = open(root)
  const {id} = w.save(a,'All')
  const ask = w.call<Result>('undo',{id})
  assert.ok('token' in ask)
  assert.ok(ask.targets.some(target => target.path === '.space/views/library/view.js'))
  w.commit('confirm',{token:ask.token})
  assert.equal(w.app.store.read('.space/views/library'),null)
  w.commit('redo',{id})
  assert.equal(w.load().html,source.html)
  assert.deepEqual(w.read(a).settings,options)
})

test('unreadable variants do not disable valid implementations or unrelated moves',t => {
  const root = folder(t)
  writeFileSync(join(root,path),body)
  writeFileSync(join(root,'Bad.view.md'),Buffer.from([255]))
  writeFileSync(join(root,'Broken.view.md'),'# Broken\n- View: broken\n- Settings: {"sources":"Invalid"}')
  const workspace = open(root)
  workspace.save(a,'All')
  assert.deepEqual(workspace.load().variants,[a])
  workspace.commit('move',{path,to:'Renamed.md',base:workspace.app.store.revision(path)})
  assert.equal(workspace.read(a).settings.source,'Renamed.md')
  assert.deepEqual(workspace.app.store.read('Bad.view.md'),Buffer.from([255]))
})
