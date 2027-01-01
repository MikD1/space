import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { request } from 'node:http'
import { WebSocket } from 'ws'
import { start } from '../server/http.ts'
import { Workspace } from '../server/workspace.ts'
import type { Row } from '../shared/model.ts'

function folder(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'space-api-'))
  t.after(() => rmSync(root, { force:true, recursive:true }))
  return root
}

async function post(origin: string, data?: object, header = origin) {
  return fetch(origin + (data ? '/api' : '/api/session'), {
    method:'POST', headers:{ 'Content-Type':'application/json', Origin: header },
    body: JSON.stringify(data ?? {})
  })
}
async function binding(origin: string) {
  const { session, window } = await (await post(origin)).json()
  return { session, window }
}

test('host, origin, session and window are mandatory and confined to this workspace', async t => {
  const first = await start(folder(t), 0)
  t.after(() => first.close())
  const { url } = first
  const forbidden = request(url, {headers:{ Host: 'bad.example' }})
  forbidden.end()
  assert.equal((await once(forbidden, 'response'))[0].statusCode, 403)
  for (const origin of ['null', '', 'https://other.invalid']) {
    assert.equal((await post(url, undefined, origin)).status, 403)
  }
  const credentials = await binding(url)
  const data = { ...credentials, action: 'create', args: { path:'A.md', from:{text:'ok'} }, op:'write' }
  for (const field of ['session','window']) assert.equal((await post(url,{...data,[field]:'no'})).status,403)
  assert.equal((await post(url, { ...data, args: { ...data.args, assignment:'fake' } })).status, 400)
  assert.equal((await post(url, { ...data, op:undefined })).status, 400)
  assert.equal(first.workspace.store.read('A.md'), null)
  assert.equal((await post(url,data)).status, 200)
  assert.equal((await fetch(url + '/A.md')).status, 404)
  const {result: actions} = await (await post(url,{ ...credentials,action:'actions',args:{} })).json()
  const create = actions.find((a:{name:string}) => a.name === 'create')
  assert.ok(create.requiresOperationId && create.args && create.result)
  assert.ok(!actions.some((a:{name:string}) => ['confirm','ask','batch'].includes(a.name)))
  assert.equal((await post(url,{...credentials,action:'actions',args:{names:['create']}})).status,400)
  const next = await start(folder(t), 0)
  t.after(() => next.close())
  assert.equal((await post(next.url,data)).status,403)
  assert.equal(next.workspace.store.read('A.md'), null)
})

test('the offline PDF worker can load bundled character maps, fonts and decoders only',async t => {
  const root = folder(t)
  writeFileSync(join(root,'Trip.pdf'),'%PDF-1.7')
  const app = await start(root,0)
  t.after(() => app.close())
  for (const file of ['cmaps/Adobe-Japan1-0.bcmap','standard_fonts/LiberationSans-Regular.ttf',
    'standard_fonts/FoxitSerif.pfb','wasm/openjpeg_nowasm_fallback.js','wasm/jbig2_nowasm_fallback.js']) {
    const response = await fetch(app.url+'/pdfjs/'+file)
    assert.ok(response.ok,file)
    if (file.endsWith('.js')) assert.equal(response.headers.get('Content-Type'),'text/javascript')
    assert.ok((await response.arrayBuffer()).byteLength>0)
  }
  for (const file of ['Trip.pdf','pdfjs/Trip.pdf','pdfjs/wasm/quickjs-eval.js','pdfjs/cmaps/Adobe-Japan1-0.bcmap?x'])
    assert.equal((await fetch(app.url+'/'+file)).status,404)
})

test('only the addressed window can acknowledge a command, without replay after reconnect', async t => {
  const app = await start(folder(t), 0)
  t.after(() => app.close())
  const key = await binding(app.url)
  const endpoint = app.url.replace('http:', 'ws:') + '/events?' + new URLSearchParams(key)
  for (const [url, origin] of [[endpoint, 'null'], [endpoint+'x', app.url]]) {
    const bad = new WebSocket(url, {origin})
    await assert.rejects(once(bad, 'open'), /socket hang up|ECONNRESET/)
  }
  const ws = new WebSocket(endpoint, {origin:app.url})
  const receive = async () => JSON.parse((await once(ws,'message'))[0].toString())
  assert.equal((await receive()).type, 'refresh')
  ws.send(JSON.stringify({type:'state', state:{revision:1,files:false}}))
  const roundtrip = once(ws,'pong')
  ws.ping()
  await roundtrip
  assert.deepEqual(await app.execute(key.window, 'inspect', {}), {revision:1,files:false})
  const command = {revision:1,action:'files',args:{show:true}}
  await assert.rejects(app.execute(key.window,'command',{...command, revision:0}), /changed/)
  await assert.rejects(app.execute((await binding(app.url)).window, 'command', command), /unavailable/)
  const run = app.execute(key.window,'command',command)
  const event = await receive()
  assert.equal(event.type,'command')
  ws.send(JSON.stringify({type:'ack',id:'stale',state:{revision:2,files:false}}))
  ws.send(JSON.stringify({type:'ack',id:event.id,state:{revision:2,files:true}}))
  assert.deepEqual(await run, {revision:2,files:true})
  const interrupted = assert.rejects(app.execute(key.window,'command',{...command, revision:2}), /disconnected/)
  await receive()
  ws.close()
  await interrupted
  const replacement = new WebSocket(endpoint,{origin:app.url})
  assert.equal(JSON.parse((await once(replacement,'message'))[0].toString()).type,'refresh')
  await assert.rejects(app.execute(key.window, 'inspect', {}), /unavailable/)
  replacement.close()
})

test('a committed operation survives a lost reply and restart, with current undo state', t => {
  const root = folder(t), actor = {window:'me'}
  const args = {path:'A.md',from:{text:'intro'}}
  const first = new Workspace(root)
  first.execute('create',args,'op',actor)
  const app = new Workspace(root)
  const replay = () => app.execute('create',args,'op',actor) as {change:Row}
  const {change} = replay()
  assert.equal(app.history.rows().length,1)
  assert.equal(change.origin,'You')
  assert.throws(() => app.execute('create',{...args,from:{text:'different'}},'op',actor), /reused/)
  assert.throws(() => app.execute('create',args,'op2',actor), /already taken/)
  const {token} = app.execute('undo',{id:change.id},'reverse',actor) as {token:string}
  app.execute('confirm',{token},undefined,actor)
  assert.equal(replay().change.state,'Undone')
  assert.equal(app.store.read('A.md'),null)
})

test('manual deletion and redo require a fresh exact user decision, even for nested and empty folders', t => {
  const root = folder(t), actor = {window:'me'}
  const app = new Workspace(root)
  const execute = (action:string,args:object,op?:string) => app.execute(action,args,op,actor)
  execute('mkdir',{path:'folder/empty'},'empty')
  execute('create',{path:'folder/A.md',from:{text:'first'}},'first')
  const ask = () => execute('delete',{path:'folder',rev:'dir'},'delete') as {token:string,targets:unknown[]}
  const confirm = (token:string) => execute('confirm',{token}) as {change:Row}
  const preview = ask()
  assert.equal(preview.targets.length,3)
  for (const wrong of [{window:'other'}, {window:'me',assignment:'agent'}])
    assert.throws(() => app.execute('confirm',{token:preview.token},undefined,wrong), /unavailable/)
  writeFileSync(join(root,'folder/A.md'),'outside')
  assert.throws(() => confirm(preview.token),/changed/)
  assert.ok(existsSync(join(root,'folder/empty')))
  const {change} = confirm(ask().token)
  assert.ok(!existsSync(join(root,'folder')))
  execute('undo',{id:change.id},'undo')
  assert.equal(app.store.read('folder/empty'),'dir')
  assert.equal(String(app.store.read('folder/A.md')),'outside')
  const pending = execute('redo',{id:change.id},'redo') as {token:string}
  assert.ok(existsSync(join(root,'folder')))
  assert.throws(() => confirm(preview.token))
  confirm(pending.token)
  assert.ok(!existsSync(join(root,'folder')))
})

test('only an active agent can skip the browser preview, and the original file must be recoverable', async t => {
  const root = folder(t), path = 'scan.bin', data = Buffer.from([255,0,254,1])
  writeFileSync(join(root,path),data)
  writeFileSync(join(root,'.gitignore'),'private.bin\n')
  writeFileSync(join(root,'private.bin'),data)
  const app = await start(root,0)
  t.after(() => app.close())
  const key = await binding(app.url)
  const {store} = app.workspace
  const args = {path,rev:store.revision(path)}
  const release = app.activateAttempt('job','run',key.window)
  const request = {...key,action:'delete',args,op:'remove'}
  assert.equal((await post(app.url,{...request,assignment:'job',attempt:'run'})).status,400)
  await assert.rejects(app.execute(key.window,'delete',args,'remove','job'),/attempt/)
  const remove = (target:typeof args) => app.execute(key.window,'delete',target,'remove','job','run')
  await assert.rejects(remove({...args,rev:'stale'}),/changed/)
  await assert.rejects(remove({...args,path:'.space/settings.json'}),/Protected/)
  await assert.rejects(remove({...args,path:'private.bin'}),/ignored/)
  assert.deepEqual(store.read('private.bin'),data)
  assert.deepEqual(store.read(path),data)
  const {change} = await remove(args) as {change:Row}
  assert.equal(change.origin,'Codex')
  assert.equal(store.read(path),null)
  release()
  await app.execute(key.window,'undo',{id:change.id},'restore')
  assert.deepEqual(store.read(path),data)
  await assert.rejects(remove(args),/attempt/)
})

test('a later Git exclusion that would block Undo prevents the entire Codex folder deletion', t => {
  const root = folder(t), actor = {window:'test',assignment:'cleanup',attempt:'run'}
  mkdirSync(join(root,'Inbox'))
  writeFileSync(join(root,'Inbox/Plan.md'),'Plan')
  writeFileSync(join(root,'Inbox/Original.bin'),'Tracked')
  const app = new Workspace(root)
  writeFileSync(join(root,'.gitignore'),'*.bin\n')
  assert.throws(() => app.execute('delete',{path:'Inbox',rev:'dir'},'remove',actor),/ignored by Git/)
  assert.equal(String(app.store.read('Inbox/Plan.md')),'Plan')
  assert.equal(String(app.store.read('Inbox/Original.bin')),'Tracked')
  assert.deepEqual(app.history.rows(),[])
})

test('undo of a Codex folder deletion restores the latest saved text, bytes and empty folders after restart', t => {
  const root = folder(t)
  mkdirSync(join(root,'Inbox/Empty'),{recursive:true})
  const data = Buffer.from([0,127,255])
  writeFileSync(join(root,'Inbox/Notes.md'),'Notes')
  writeFileSync(join(root,'Inbox/image.png'),data)
  writeFileSync(join(root,'Index.md'),'[[Inbox/Notes]]')
  let app = new Workspace(root)
  const user = {window:app.store.openWriter()}
  const path = 'Inbox/Notes.md', op = 'draft:'+user.window+':1'
  app.execute('writeDraft',{path,base:app.store.revision(path),text:'Recent edit'},op,user)
  assert.deepEqual(app.history.rows(),[])
  const {change} = app.execute('delete',{path:'Inbox',rev:'dir'},'remove',
    {...user,assignment:'cleanup',attempt:'first'}) as {change:Row}
  assert.equal(app.store.read('Inbox'),null)
  app = new Workspace(root)
  assert.deepEqual(app.history.rows().map(row => row.op),['remove',op])
  app.execute('undo',{id:change.id},'restore',user)
  assert.equal(app.store.read('Inbox/Empty'),'dir')
  assert.equal(String(app.store.read(path)),'Recent edit')
  assert.deepEqual(app.store.read('Inbox/image.png'),data)
  const preview = app.execute('redo',{id:change.id},'again',user) as {references:string[]}
  assert.deepEqual(preview.references,['Index.md'])
  assert.equal(app.store.read('Inbox'),'dir')
})

test('record paths, aliases and symlinks are inaccessible through text and binary actions', t => {
  const root = folder(t)
  const app = new Workspace(root)
  symlinkSync(tmpdir(),join(root,'link'))
  for (const name of ['settings.json','tabs.json']) writeFileSync(join(root,'.space',name),'{}')
  for (const path of ['.git/HEAD','.space/settings.json','.space/pending/write.json','.space/chats/x.md',
    '.space/assignments/x.json','.space/tabs.json','.space/SETTINGS.JSON','.space/../x.md','/x.md','./x.md','link/x.md']) {
    for (const [action,args] of Object.entries({
      create:{path,from:{text:'x'}}, stat:{path}, read:{path,as:'bytes'}, editText:{path,base:'a'.repeat(64),text:'x'}
    })) assert.throws(() => app.execute(action,args,'test',{window:'me'}))
  }
  assert.equal(app.history.rows().length,0)
})

test('group retry resumes the recorded set, preserving unrelated changes and individual undos', t => {
  const root = folder(t), actor = {window:'me'}, assignment = 'organize'
  for (const path of ['A.md','B.md','C.md']) writeFileSync(join(root,path),'Before\n')
  let app = new Workspace(root)
  const ids = ['A.md','B.md','C.md'].map(path => {
    const args = {path,base:app.store.revision(path),text:'After\n'}
    const saved = app.execute('editText',args,path,{...actor,assignment}) as {change:Row}
    return saved.change.id
  })
  app.execute('undo',{id:ids[0]},'separate',actor)
  app.notify = () => { throw Error('Disconnect') }
  assert.throws(() => app.execute('undoGroup',{assignment},'batch',actor),/Disconnect/)
  app = new Workspace(root)
  assert.deepEqual(app.history.members(assignment,true),ids.slice(2))
  app.execute('undoGroup',{assignment},'batch',actor)
  assert.deepEqual(app.history.members(assignment,true),ids.slice(1))
  writeFileSync(join(root,'C.md'),'Before\nLater\n')
  app.poll()
  app.execute('redoGroup',{assignment},'restore',actor)
  app.execute('undoGroup',{assignment},'batch',actor)
  app.execute('redoGroup',{assignment},'restore',actor)
  assert.equal(app.store.read('A.md')?.toString(),'Before\n')
  assert.equal(app.store.read('B.md')?.toString(),'After\n')
  assert.equal(app.store.read('C.md')?.toString(),'After\nLater\n')
})

test('undo removes implicit parents only while empty', t => {
  const app = new Workspace(folder(t))
  const execute = (action:string,args:object,op?:string) =>
    app.execute(action,args,op,{window:'me'}) as {change:Row, token:string}
  const {change} = execute('mkdir',{path:'one/two/three'},'create')
  const undo = (op:string) => execute('confirm',{token:execute('undo',{id:change.id},op).token})
  undo('undo1')
  assert.equal(app.store.read('one'),null)
  execute('redo',{id:change.id},'redo')
  execute('mkdir',{path:'one/other'},'other')
  undo('undo2')
  assert.equal(app.store.read('one/two'),null)
  assert.equal(app.store.read('one/other'),'dir')
})

test('undo of a nested note never claims a replacement parent, even after redo or restart', t => {
  for (const move of [true,false]) {
    const root = folder(t)
    let app = new Workspace(root)
    const run = (action:string,args:object,op?:string) =>
      app.execute(action,args,op,{window:'me'}) as {change:Row,token:string,targets:{path:string}[]}
    const path = 'Trips/Plan.md'
    const {id} = run('create',{path,from:{text:'By rail'}},'start').change
    if (move) run('move',{path:'Trips',to:'Journeys',rev:'dir'},'rename')
    else run('confirm',{token:run('undo',{id},'first').token})
    run('mkdir',{path:'Trips'},'replacement')
    if (!move) run('redo',{id},'restore')
    app = new Workspace(root)
    const {token,targets} = run('undo',{id},'reverse')
    const note = move ? 'Journeys/Plan.md' : path
    assert.deepEqual(targets.map(e=>e.path),[note])
    run('confirm',{token})
    assert.equal(app.store.read(note),null)
    assert.equal(app.store.read('Trips'),'dir')
    if (move) assert.equal(app.store.read('Journeys'),'dir')
  }
})
