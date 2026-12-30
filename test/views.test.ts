import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
function open(root:string, viewDirectory?:string) {
  const app = new Workspace(root,viewDirectory)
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
    views: () => call<{implementation:string,name:string,icon:string}[]>('views'),
    resolve: (id = implementation) => call<CustomView>('resolveView',{implementation:id}),
    load: () => call<LoadedSource>('loadSource',{implementation}),
    read: (path:string) => call<CustomView>('readView',{path})
  }
}

test('view defaults and variants round-trip Unicode separators inside JSON strings', t => {
  const w = open(folder(t))
  const settings = {source:'Some\u2028File.md',label:'Line\u2029break'}
  w.commit('saveCustom',{path:a,implementation,source,settings})
  assert.deepEqual(w.resolve().settings,settings)
  assert.deepEqual(w.read(a).settings,settings)
})

test('one entry keeps the original settings through code edits, deleting both files, moves and restart',t => {
  const root = folder(t), w = open(root)
  const note = 'Books/List.md'
  const settings = {source:note,folder:'Books',sources:[note],filter:'All'}
  w.commit('save',{path:note,base:'absent',text:'- [ ] Example'})
  const icon = 'book'
  w.commit('saveCustom',{path:a,implementation,source,settings,icon})
  w.commit('saveView',{path:b,implementation,settings:{...settings,filter:'Unread'}})
  const original = {name:'All',implementation,settings,icon}
  const definition = String(w.app.store.read('.space/views/library/view.md'))
  assert.equal(definition, '# All\n\n- API: 1\n- Icon: book\n- Settings: ' + JSON.stringify(settings) + '\n')
  const file = w.app.store.read(a)
  const code = w.commit('updateSource',{implementation,base:w.load().rev,source:{...source,js:'next()'}})
  assert.deepEqual(w.resolve(),original)
  assert.equal(w.resolve().source,undefined)
  w.commit('undo',{id:code.id})
  w.commit('move',{path:a,base:w.app.store.revision(a),to:'New name.view.md'})
  assert.deepEqual(w.app.store.read('New name.view.md'),file)
  assert.equal(w.read('New name.view.md').name,'New name')
  assert.equal(w.read('New name.view.md').viewName,'All')
  w.remove('New name.view.md')
  assert.deepEqual(w.resolve(),original)
  const deleted = w.remove(b)
  const tabs = {targets:['view:library','view:graph','view:tasks'],active:0}
  w.call('saveTabs',tabs)
  assert.throws(() => w.call('saveTabs',{targets:['view:../outside'],active:0}))
  assert.throws(() => w.call('saveTabs',{targets:['tasks'],active:0}))
  const move = w.commit('move',{path:'Books',base:'dir',to:'Reading'})
  assert.deepEqual(w.resolve().settings,{source:'Reading/List.md',folder:'Reading',sources:['Reading/List.md'],filter:'All'})
  const restarted = open(root)
  assert.deepEqual(restarted.call<Snapshot>('snapshot').tabs,tabs)
  assert.deepEqual(restarted.views().filter(v => v.implementation === implementation),[{implementation,name:'All',icon}])
  assert.deepEqual(restarted.load().variants,[])
  assert.equal(restarted.resolve().settings.folder,'Reading')
  restarted.commit('undo',{id:move.id})
  assert.deepEqual(restarted.resolve(),original)
  restarted.commit('saveView',{path:a,implementation,settings:restarted.resolve().settings})
  restarted.commit('undo',{id:deleted.id})
  assert.equal(restarted.read(b).settings.filter,'Unread')
  assert.deepEqual(restarted.read(a),{...original,viewName:original.name})
  assert.equal(restarted.load().js,source.js)
})

test('discover only shipped views and protect their IDs without executing workspace overrides',t => {
  const root = folder(t), w = open(root)
  const entries = w.views()
  assert.deepEqual(entries.map(row => row.implementation).sort(),['graph','tasks'])
  assert.deepEqual(entries.find(row => row.implementation === 'graph'),
    {implementation:'graph',name:'Knowledge Graph',icon:'network'})
  assert.equal(entries.find(row => row.implementation === 'tasks')?.name,'Tasks')
  for (const {implementation:id,name,icon} of entries) {
    const view = w.resolve(id)
    assert.equal(view.name,name)
    assert.equal(view.icon,icon)
    assert.ok(view.source?.js)
    assert.deepEqual(w.call('example',{implementation:id}),view)
    for (const implementation of [id,id.toUpperCase()])
      assert.throws(() => w.commit('saveCustom',{path:a,implementation,source,settings:{}}),/implementation ID/)
  }
  assert.equal(w.app.store.read('.space/views'),null)
  assert.deepEqual(w.app.history.rows(),[])
  const code = w.resolve('graph')
  for (const id of ['graph','GRAPH']) {
    const dir = join(root,'.space/views/',id)
    mkdirSync(dir,{recursive:true})
    writeFileSync(join(dir,'view.md'),serializeMetadata({name:'Imposter',implementation:id,settings:{}}))
    writeFileSync(join(dir,'view.js'),'throw Error("Wrong code")')
  }
  const restart = open(root)
  assert.deepEqual(restart.views(),entries)
  assert.deepEqual(restart.resolve('graph'),code)
  assert.throws(() => restart.call('loadSource',{implementation:'graph'}),/read-only/)
  assert.throws(() => restart.commit('updateSource',{implementation:'graph',base:'absent',source}),/read-only/)
  assert.throws(() => restart.resolve('GRAPH'),/read-only/)
  assert.throws(() => restart.commit('saveView',{path:a,implementation:'missing',settings:{}}))
  assert.equal(restart.app.store.read(a),null)
  for (const id of ['bookshelf','overview']) {
    restart.commit('saveCustom',{path:id+'.view.md',implementation:id,source,settings:{}})
    assert.equal(restart.resolve(id).name,id)
  }
})

test('two saved graphs follow the installed code on upgrade and preserve their separate settings',t => {
  const root = folder(t), shipped = folder(t)
  cpSync(join(import.meta.dirname,'../sdk/examples'),shipped,{recursive:true})
  const w = open(root,shipped)
  const graph = w.resolve('graph')
  const variants = [
    {path:'Travel.view.md',settings:{folderColors:true,arrows:false}},
    {path:'Projects/Arrows.view.md',settings:{folderColors:false,arrows:true}}
  ]
  for (const {path,settings} of variants) {
    const row = w.commit('saveView',{path,implementation:'graph',settings})
    assert.deepEqual(row.paths,[path])
    assert.equal(String(w.app.store.read(path)),'- View: graph\n- Settings: ' + JSON.stringify(settings) + '\n')
    assert.deepEqual(w.read(path).source,graph.source)
  }
  assert.equal(w.app.store.read('.space/views'),null)
  assert.deepEqual(w.resolve('graph'),graph)
  const definition = join(shipped,'graph/view.md')
  const original = readFileSync(definition)
  writeFileSync(definition,'# Graph\n- API: 2\n')
  const broken = w.read(variants[0].path)
  assert.match(broken.installationError!,/Unsupported Space API/)
  assert.deepEqual(broken.settings,variants[0].settings)
  assert.equal(broken.source,undefined)
  writeFileSync(definition,original)
  const upgrade = graph.source!.js + '\n// Updated graph\n'
  writeFileSync(join(shipped,'graph/view.js'),upgrade)
  const restarted = open(root,shipped)
  for (const {path,settings} of variants) {
    assert.equal(restarted.read(path).source?.js,upgrade)
    assert.deepEqual(restarted.read(path).settings,settings)
    restarted.remove(path)
  }
  assert.equal(open(root,shipped).resolve('graph').source?.js,upgrade)
})

test('an independent custom view can use Tasks source without changing the shipped view or its variants',t => {
  const w = open(folder(t))
  const original = w.call<CustomView>('example',{implementation:'tasks'})
  const saved = {...original.settings,date:'Tomorrow'}
  w.commit('saveView',{path:a,implementation:'tasks',settings:saved})
  w.commit('saveCustom',{path:b,implementation,source:original.source,settings:original.settings})
  assert.deepEqual(w.load().variants,[b])
  w.commit('updateSource',{implementation,base:w.load().rev,source:{...original.source,css:'body { color: red }'}})
  assert.notEqual(w.load().css,original.source!.css)
  assert.deepEqual(w.resolve('tasks'),original)
  assert.deepEqual(w.read(a).source,original.source)
  assert.deepEqual(w.read(a).settings,saved)
  assert.throws(() => w.call('example',{implementation}),/built-in/)
})

test('an additional shipped directory supplies defaults that follow workspace moves without installation',t => {
  const root = folder(t), shipped = folder(t)
  cpSync(join(import.meta.dirname,'../sdk/examples/graph'),join(shipped,'map'),{recursive:true})
  const settings = {source:'Projects/Trip.md',folder:'Projects',sources:['Projects/Trip.md']}
  const catalog = {name:'Travel map',implementation:'map',settings}
  writeFileSync(join(shipped,'map/view.md'),serializeMetadata(catalog))
  const w = open(root,shipped)
  assert.deepEqual(w.resolve('map').settings,settings)
  w.commit('save',{path:settings.source,base:'absent',text:'Notes'})
  const move = w.commit('move',{path:'Projects',base:'dir',to:'Archive'})
  assert.deepEqual(w.resolve('map').settings,{source:'Archive/Trip.md',folder:'Archive',sources:['Archive/Trip.md']})
  w.commit('undo',{id:move.id})
  assert.deepEqual(w.resolve('map').settings,settings)
  assert.equal(w.app.store.read('.space/views'),null)
})

test('malformed definitions cannot disable unrelated views, execute as valid code or be overwritten by moves',t => {
  const root = folder(t)
  mkdirSync(join(root,'.space/views/bad'),{recursive:true})
  writeFileSync(join(root,'.space/views/bad/view.md'),Buffer.from([255]))
  writeFileSync(join(root,path),body)
  const w = open(root)
  w.save(a,'All')
  const api = '.space/views/library/view.md'
  assert.throws(() => w.resolve('bad'),/view\.md/)
  assert.equal(w.views().find(v => v.implementation === implementation)?.name,'All')
  assert.throws(() => w.commit('move',{path:api,base:w.app.store.revision(api),to:'Notes.md'}))
  assert.throws(() => w.commit('move',{path,base:w.app.store.revision(path),to:'.space/views/fake/view.md'}))
  w.commit('move',{path,base:w.app.store.revision(path),to:'Note.md'})
  assert.equal(w.resolve().settings.source,'Note.md')
  for (const invalid of ['- API: 1\n','# Library\n- API: 1\n- Icon: !bad\n- Settings: {}\n',
    '# Library\n- Icon: book\n- Settings: []\n- API: 1\n']) {
    writeFileSync(join(root,api),invalid)
    assert.throws(() => w.resolve(),/view\.md/)
    assert.throws(() => w.load(),/view\.md/)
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
  const second = w.commit('saveView',{path:b,implementation,settings:{...options,filter:'Unread'}})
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
  w.call('saveTabs',{targets:['file:'+saved],active:0})
  const copy = folder(t)
  cpSync(root,copy,{recursive:true})
  const reopened = open(copy)
  assert.deepEqual(reopened.call<Snapshot>('snapshot').tabs,{targets:['file:'+saved],active:0})
  assert.equal(reopened.load().js,source.js)
  assert.equal(reopened.read(saved).implementation,implementation)
  writeFileSync(join(copy,'.space/views/library/view.md'),'- API: 22\n')
  assert.throws(() => reopened.load(),/Unsupported Space API version/)
  rmSync(join(copy,'.space/views/library'),{recursive:true})
  assert.throws(() => reopened.load(),/index.html/)
  assert.equal(reopened.read(saved).settings.source,'Books/Reading.md')
  assert.equal(String(reopened.app.store.read('Books/Reading.md')),body.replace('Library','Reading'))
})

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')

test('invalid IDs and failed source storage create no variant. Image reads validate paths and content', t => {
  const root = folder(t)
  writeFileSync(join(root,path),body)
  writeFileSync(join(root,'cover.png'),png)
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
  const image = w.call<{mime:string,base64:string}>('attachment',{path:'cover.png'})
  assert.equal(image.mime,'image/png')
  assert.equal(image.base64,png.toString('base64'))
  assert.throws(() => w.call('attachment',{path:'other.png'}),/supported image/)
  assert.throws(() => w.call('attachment',{path:'cover.png',note:'.space/settings.json'}))
  assert.equal(w.app.history.rows().length,0)
})

test('views can read images directly from ordinary folders and shared attachments only', t => {
  const root = folder(t)
  const month = '.space/attachments/2026-12'
  const cover = month + '/cover.png'
  const other = '.space/attachments-old/cover.png'
  const data = month + '/data.txt'
  mkdirSync(join(root,month),{recursive:true})
  mkdirSync(join(root,'.space/attachments-old'))
  mkdirSync(join(root,'Books'))
  const note = 'Books/List.md'
  writeFileSync(join(root,note),`![Cover](../${cover}) ![Old](../${other}) ![Text](../${data})`)
  writeFileSync(join(root,month,'Private.md'),'![Cover](cover.png)')
  writeFileSync(join(root,data),'Private')
  for (const file of [cover,other,month+'/unused.png','Books/unused.png','.space/private.png']) writeFileSync(join(root,file),png)
  const w = open(root)
  assert.deepEqual(w.call('sources'),{notes:[note],folders:['Books']})
  const image = w.call<{mime:string,base64:string}>('attachment',{path:cover})
  assert.equal(image.mime,'image/png')
  assert.equal(image.base64,png.toString('base64'))
  for (const file of [month+'/unused.png','Books/unused.png']) {
    assert.equal(w.call<{base64:string}>('attachment',{path:file}).base64,image.base64)
  }
  for (const file of [other,'.space/private.png',data,month+'/Private.md','Books/../Books/unused.png','.git/x.png']) {
    assert.throws(() => w.call('attachment',{path:file}),/Expected a local workspace image|Protected or invalid path/)
  }
  assert.throws(() => w.call('attachment',{path:cover,note}),/Invalid arguments/)
  writeFileSync(join(root,'large.png'),Buffer.alloc(20*1024*1024+1))
  assert.throws(() => w.call('attachment',{path:'large.png'}),/20 MiB/)
})

test('only an active attempt can invoke a published view deletion, once and on the current instance', async t => {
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
  ws.send(JSON.stringify({type:'state',state:{revision:3}}))
  const pong = once(ws,'pong')
  ws.ping()
  await pong
  await assert.rejects(invoke(deletion),/unavailable/)
  assert.equal(String(app.workspace.store.read(path)),'Changed')
  const fresh = await publish('delete',{path,base:app.workspace.store.revision(path)},4)
  const removed = await invoke(fresh) as Result
  assert.ok('change' in removed)
  assert.equal(removed.change.assignment,'job')
  assert.equal(app.workspace.store.read(path),null)
  await assert.rejects(invoke(fresh),/already invoked/)
  await app.execute(window,'undo',{id:removed.change.id},randomUUID())
  const late = await publish('delete',{path,base:app.workspace.store.revision(path)},5)
  release()
  await assert.rejects(invoke(late),/attempt/)
  assert.equal(String(app.workspace.store.read(path)),'Changed')
  assert.equal(app.workspace.history.rows().length,2)
  ws.close()
})

test('host actions are bound to the current view and cannot supply another view ID',async t => {
  const app = await start(folder(t),0)
  t.after(() => app.close())
  const response = await fetch(app.url + '/api/session',{
    method:'POST',headers:{Origin:app.url,'Content-Type':'application/json'},body:'{}'
  })
  const {window,session} = await response.json()
  const socket = new WebSocket(app.url.replace('http:', 'ws:') + '/events?' + new URLSearchParams({window,session}),{origin:app.url})
  await once(socket,'message')
  const instance = randomUUID()
  const release = app.activateAttempt('job','try',window)
  t.after(() => { release(); socket.close() })
  const actions = ['restoreSettings','openDefault','retryIndex'].map(action => ({
    action,name:action,description:action,args:{}
  }))
  const custom = {instance,implementation,settings:{},selection:null,filters:{},actions}
  const state = {revision:1,custom}
  socket.send(JSON.stringify({type:'state',state}))
  const ping = once(socket,'pong')
  socket.ping()
  await ping
  const invoke = (name:string,args = {}) => app.execute(window,'invokeView',{instance,name,args,revision:1},
    randomUUID(),'job','try')
  await assert.rejects(invoke('openDefault',{implementation:'graph'}),/changed/)
  for (const [name,action,args] of [
    ['restoreSettings','resetViewSettings',{}], ['openDefault','view',{implementation}]
  ] as const) {
    const message = once(socket,'message')
    const acknowledgment = invoke(name)
    const command = JSON.parse((await message)[0].toString())
    assert.equal(command.action,action)
    assert.deepEqual(command.args,args)
    socket.send(JSON.stringify({type:'ack',id:command.id,state}))
    await acknowledgment
  }
  await invoke('retryIndex')
  await assert.rejects(invoke('retryIndex'),/already invoked/)
  assert.deepEqual(app.workspace.history.rows(),[])
})

test('observed code changes identify variants at the time of the edit, without executing the source', t => {
  const root = folder(t), w = open(root)
  w.save(a,'All')
  writeFileSync(join(root,'.space/views/library/view.js'),'throw Error("Do not execute")')
  w.app.poll()
  const changed = w.app.history.rows().find(row => row.origin === 'External')!
  assert.deepEqual(changed.variants,[a])
  w.commit('saveView',{path:b,implementation,settings:options})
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
  writeFileSync(join(root,'Broken.view.md'),'- View: broken\n- Settings: {"sources":"Invalid"}')
  const workspace = open(root)
  workspace.save(a,'All')
  assert.deepEqual(workspace.load().variants,[a])
  workspace.commit('move',{path,to:'Renamed.md',base:workspace.app.store.revision(path)})
  assert.equal(workspace.read(a).settings.source,'Renamed.md')
  assert.deepEqual(workspace.app.store.read('Bad.view.md'),Buffer.from([255]))
})
