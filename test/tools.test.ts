import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { z } from 'zod'
import { local } from './control.ts'
import { catalog } from '../shared/api.ts'
import { rev } from '../server/store.ts'
import type { Row } from '../shared/model.ts'
import { writeTranscript } from '../shared/search.ts'
import type { LoadedSource } from '../shared/views.ts'

const body = '# Notes\n\nRed\nGreen\nBlue\n'
const path = 'Notes.md'
const version = (body:string) => rev(Buffer.from(body))
const patch = (path:string,hunk:string,kind='Update') =>
  '*** Begin Patch\n*** '+kind+' File: '+path+'\n'+hunk+'*** End Patch'
const add = (path:string,op:string) => ({action:'create',args:{path,from:{text:'Hi'}},op})

test('agent discovery lists compact metadata and returns only requested argument schemas',async t => {
  const {send,call} = await local(t)
  await send('tools')
  const entries = await call('actions') as {name:string,description:string,requiresOperationId:boolean}[]
  const actions = entries.map(row => row.name)
  assert.equal(new Set(actions).size,actions.length)
  for (const entry of entries) {
    assert.deepEqual(Object.keys(entry).sort(),['description','name','requiresOperationId'])
    assert.ok(entry.description)
    assert.equal(typeof entry.requiresOperationId,'boolean')
  }
  assert.equal(entries.find(row => row.name === 'create')?.requiresOperationId,true)
  const descriptions = Object.fromEntries(entries.map(row => [row.name,row.description]))
  assert.match(descriptions.search,/Note\.md#L7.*space:chat\/\{conversation\}\/\{message\}/)
  assert.match(descriptions.document,/\.pdf#page=3/)
  assert.match(descriptions.invokeView,/bound operation.*refreshing.*never authorizes a write/)
  assert.match(descriptions.command,/revision.*inspect/i)
  assert.match(descriptions.downloadAttachment,/change\.paths\[0\].*Embed only PNG, JPEG, GIF, WebP, AVIF or BMP/)
  assert.match(descriptions.patch,/base=absent.*Add.*rev/)
  assert.match(descriptions.restore,/detail.*read/)
  assert.match(descriptions.saveView,/existing/)
  assert.match(descriptions.saveCustom,/\/sdk\/README\.md/)
  assert.match(descriptions.batch,/each mutation.*op/i)
  assert.equal(entries.find(row => row.name === 'batch')?.requiresOperationId,false)
  const browserOnly = ['confirm','agent','saveTabs','writeDraft','finishDraft','preview','editText','pasteImage']
  for (const name of Object.keys(catalog)) assert.equal(actions.includes(name),!browserOnly.includes(name),name)
  const names = ['read','search','ask','actions']
  const selected = await call('actions',{names}) as {name:string,args:{properties:object}}[]
  assert.deepEqual(selected.map(row => row.name),names)
  for (const [index,{args,...entry}] of selected.entries()) {
    assert.deepEqual(entry,entries.find(row => row.name === names[index]))
    assert.ok(Object.hasOwn(args.properties,['path','query','question','names'][index]))
  }
  const paged = await call('actions',{names:['search','links','tasks']}) as
    {args:{properties:{cursor:{description:string}}}}[]
  for (const {args} of paged) assert.match(args.properties.cursor.description,/next as cursor.*coverage\.partial/)
  const saves = await call('actions',{names:['create','replace']}) as
    {args:{properties:{inputs:{description:string}}}}[]
  for (const {args} of saves) assert.match(args.properties.inputs.description,/\/scratch\/.*all original refs.*\[\].*omit otherwise/i)
  for (const forbidden of browserOnly) await assert.rejects(call(forbidden))
  for (const name of [...browserOnly,'missing','constructor','__proto__'])
    await assert.rejects(call('actions',{names:['read',name]}),/Unknown action/)
  for (const args of [{names:[]},{names:'read'},{names:['read','read']},{names:[42]},{all:true}])
    await assert.rejects(call('actions',args),/Invalid arguments/)
})

test('compact command discovery retains every window command constraint',async t => {
  const {send,call} = await local(t)
  await send('commands')
  const [{args}] = await call('actions',{names:['command']}) as {args:z.core.JSONSchema.JSONSchema}[]
  const {$schema,properties,oneOf,...common} = args
  assert.ok(properties && oneOf)
  const full = z.toJSONSchema(catalog.command.args)
  assert.ok(JSON.stringify(args).length < JSON.stringify(full).length)
  assert.deepEqual({$schema,oneOf:oneOf.map(variant => ({
    ...common,...variant,properties:{...properties,...variant.properties}
  }))},full)
})

test('read advertises and enforces separate byte ranges for agents and browsers',async t => {
  const {send,app,call} = await local(t,{[path]:Buffer.alloc(256*1024+1)})
  await send('ranges')
  type Entry = {name:string,args:{properties:{length:{maximum:number}}}}
  const [agent] = await call('actions',{names:['read']}) as Entry[]
  const browser = (await app.execute('local','actions',{}) as Entry[]).find(a => a.name === 'read')!
  assert.equal(agent.args.properties.length.maximum,4096)
  assert.equal(browser.args.properties.length.maximum,256*1024)
  const bytes = (length:number) => ({path,as:'bytes',length})
  assert.partialDeepStrictEqual(await call('read',bytes(4096)),{next:4096})
  await assert.rejects(call('read',bytes(4097)),/at most 4096 bytes/)
  assert.partialDeepStrictEqual(await app.execute('local','read',bytes(256*1024)),{next:256*1024})
  await assert.rejects(app.execute('local','read',bytes(256*1024+1)),/Invalid arguments/)
})

test('substitutions, versioned patches and protected paths',async t => {
  const {send,app,call,chat} = await local(t,{[path]:body})
  await send('alpha','a')
  for (const target of ['.git/HEAD','.space/assignments/alpha.json','.space/chats/a.md',
    '.space/pending/job-alpha.json','.space/tabs.json','.space/settings.json','../escape.md']) {
    await assert.rejects(call('read',{path:target}))
    await assert.rejects(call('patch',{base:'absent',patch:patch(target,'+unsafe\n','Add')},'bad'))
  }
  const exact = {base:version(body),patch:patch(path,'@@\n Red\n-Green\n+Purple\n Blue\n')}
  const result = await call('patch',exact,'color') as {change:Row}
  assert.equal(result.change.op,'alpha:color')
  assert.equal(String(app.workspace.store.read(path)),body.replace('Green','Purple'))
  assert.deepEqual(await call('patch',exact,'color'),result)
  await assert.rejects(call('patch',exact,'obsolete'),/Purple/)
  const ambiguous = 'Red\nRed\n'
  await call('create',{path:'Dup.md',from:{text:ambiguous}},'duplicate')
  await assert.rejects(call('patch',{base:version(ambiguous),patch:patch('Dup.md','@@\n-Red\n+Blue\n')},'ambiguous'),/conflict/)
  const rule = '.space/instructions.md'
  const original = '# Personal preferences\n'
  await call('patch',{base:'absent',patch:patch(rule,'+'+original,'Add')},'rules')
  await call('patch',{base:version(original),patch:patch(rule,'@@\n # Personal preferences\n+Use citations.\n')},'policy')
  assert.equal(String(app.workspace.store.read(rule)),original+'Use citations.\n')
  assert.equal(app.workspace.store.revision('.space/skills'),'absent')
  await call('pin',{path})
  assert.equal((await chat('a')).pin,path)
  await call('move',{path,to:'Renamed.md',rev:app.workspace.store.revision(path)},'rename')
  assert.equal((await chat('a')).pin,'Renamed.md')
  await call('pin',{path:null})
  assert.equal((await chat('a')).pin,undefined)
  await assert.rejects(call('command',{revision:1,action:'history',args:{}}),/Window unavailable/)
  assert.equal(app.workspace.history.rows().length,5)
})

test('Stop blocks a queued batch deletion and lost replies never replay an undone change',async t => {
  const {send,call,agent,app,control,job} = await local(t,{[path]:body})
  await send('beta','b')
  const {attempt} = await job('beta')
  const old = control.turn
  const first = add('Made.md','make')
  const remove = {action:'patch',op:'remove',args:{base:version(body),patch:patch(path,'','Delete')}}
  const question = 'Which note is obsolete?'
  const batch = call('batch',{items:[first,{action:'ask',args:{question}},remove,add('Late.md','late')]})
  const rejected = assert.rejects(batch,/stopped|attempt|expired|active|available/i)
  await t.waitFor(async () => assert.equal((await job('beta')).question,question))
  await agent({action:'stop',id:'beta',attempt})
  await rejected
  await assert.rejects(old.call(remove),/active/)
  const row = app.workspace.history.rows()[0]
  assert.equal(row.op,'beta:make')
  const next = await app.execute('local','undo',{id:row.id},'manual') as {token:string}
  await app.execute('local','confirm',{token:next.token})
  await agent({action:'retry',id:'beta',attempt})
  await assert.rejects(old.call(add('Late.md','late')))
  const outcome = await control.turn.call(first) as {change:Row}
  assert.equal(outcome.change.state,'Undone')
  assert.match(control.turn.prompt,/Undone/)
  const fresh = await control.turn.call(add('Made.md','regenerated')) as {change:Row}
  assert.equal(fresh.change.id,row.id)
  assert.equal(fresh.change.state,'Undone')
  assert.equal(app.workspace.store.read('Made.md'),null)
  const results = await call('batch',{items:[first,add('Another.md','next'),add('Another.md','duplicate')]}) as {error?:string}[]
  assert.equal(results.length,3)
  assert.match(results[2].error!,/Name already taken/)
  assert.equal(app.workspace.store.read('Late.md'),null)
  assert.equal(String(app.workspace.store.read(path)),body)
  assert.equal(app.workspace.history.rows().length,2)
})

test('a queued batch deletion is rejected while a concurrent question awaits an answer',async t => {
  const {send,call,agent,app,job} = await local(t,{[path]:body})
  await send('queue')
  const remove = {action:'delete',args:{path,rev:version(body)},op:'remove'}
  const batch = call('batch',{items:[remove]})
  const question = call('ask',{question:'Which note is obsolete?'})
  const {id,attempt,questionId} = await job('queue')
  const [result] = await batch as {error?:string}[]
  await agent({action:'answer',id,attempt,questionId:questionId!,text:path})
  assert.equal(await question,path)
  assert.equal(String(app.workspace.store.read(path)),body)
  assert.deepEqual(app.workspace.history.rows(),[])
  assert.match(result.error!,/Waiting for input/)
  await call(remove.action,remove.args,remove.op)
  assert.equal(app.workspace.store.read(path),null)
})

test('a patch deletion and creation finish in one batch and support immediate group undo and redo',async t => {
  const {send,job,call,agent,app} = await local(t,{[path]:body})
  await send('erase')
  const args = {base:version(body),patch:patch(path,'','Delete')}
  await assert.rejects(call('patch',{...args,base:version('Old')},'stale'),/Patch conflict/)
  assert.equal(String(app.workspace.store.read(path)),body)
  const items = [{action:'patch',op:'remove',args},add('New.md','create')]
  const results = await call('batch',{items}) as {result:{change:Row}}[]
  const [removed,created] = results.map(row => row.result.change)
  const {attempt,status,changes} = await job('erase')
  assert.equal(status,'running')
  assert.deepEqual(changes,[removed.id,created.id])
  assert.equal(app.workspace.store.read(path),null)
  assert.equal(String(app.workspace.store.read('New.md')),'Hi')
  await call('undoGroup',{assignment:'erase'},'back')
  assert.equal(String(app.workspace.store.read(path)),body)
  assert.equal(app.workspace.store.read('New.md'),null)
  await call('redoGroup',{assignment:'erase'},'forward')
  assert.equal(app.workspace.store.read(path),null)
  assert.equal(String(app.workspace.store.read('New.md')),'Hi')
  await agent({action:'stop',id:'erase',attempt})
  await app.execute('local','undo',{id:removed.id},'manual')
  await agent({action:'retry',id:'erase',attempt})
  const replay = await call('patch',args,'again') as {change:Row}
  assert.equal(replay.change.id,removed.id)
  assert.equal(replay.change.state,'Undone')
  assert.equal(String(app.workspace.store.read(path)),body)
  assert.equal(app.workspace.history.rows().length,2)
})

test('input revisions, exported JSON, unreadable sources and original PDF pages remain independent of notes',async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  await page.setContent('<p style="break-after:page">Capacity 25</p><p>Room 409</p>')
  const pdf = await page.pdf()
  const path = 'Old/Guide.pdf', base = rev(pdf)
  const {send,app,call,put,root} = await local(t,{
    [path]:pdf,'Old/Chat.json':'[{"title":"Train"}]','Old/Broken.pdf':'invalid'
  })
  await send('index')
  const find = async () => await call('files',{inventory:true,folder:'Old'}) as {items:{path:string,rev:string,processed:boolean}[]}
  const {items} = await find()
  assert.equal(items.length,3)
  const input = items.find(row => row.path.endsWith('json'))!
  const original = await call('document',{path:input.path,rev:input.rev}) as {text:string}
  assert.equal(JSON.parse(original.text)[0].title,'Train')
  await call('processed',{path:input.path,rev:input.rev})
  assert.ok((await find()).items.some(row => row.processed))
  put(input.path,'[]')
  assert.ok(!(await find()).items.some(row => row.processed))
  await assert.rejects(call('processed',{path:input.path,rev:input.rev}),/changed/)
  await assert.rejects(call('document',{path:'Old/Broken.pdf',rev:version('invalid')}),/Cannot extract/)
  const second = await call('document',{path,rev:base,page:2}) as {text:string,pages:number}
  assert.equal(second.pages,2)
  assert.match(second.text,/Room 409/)
  assert.deepEqual(readFileSync(join(root,path)),pdf)
  assert.equal(app.workspace.history.rows().length,0)
})

test('repair assistant citations and quotation paths without changing quoted content',async t => {
  const text = 'See [this part](Notes.md#L4) or [[Notes]].'
  const {send,call,app,chat} = await local(t,{[path]:body,'.space/chats/trip.md':writeTranscript({
    id:'trip',title:'Trip',pin:path,messages:[{role:'user',text:'Quote',id:'one',quote:{path,text}},
      {role:'assistant',id:'two',text}]
  })})
  await send('read')
  const row = await call('move',{path,to:'Plan.md',rev:version(body)},'route') as {change:Row}
  const result = await chat('trip')
  assert.deepEqual(result.messages[0].quote,{path:'Plan.md',text})
  assert.equal(result.messages[1].text,'See [this part](Plan.md#L4) or [[Plan]].')
  assert.equal(result.pin,'Plan.md')
  await app.execute('local','undo',{id:row.change.id},'back')
  assert.equal((await chat('trip')).messages[1].text,text)
  assert.equal((await chat('trip')).pin,path)
})

test('an implementation patch uses its file revision and records all variants',async t => {
  const {send,call,app} = await local(t)
  await send('preview')
  const implementation = 'custom'
  await call('saveCustom',{path:'One.view.md',implementation,
    settings:{},source:{api:1,js:'display()',html:'',css:''}},'One')
  await call('saveView',{path:'Two.view.md',implementation,settings:{}},'Two')
  const path = '.space/views/custom/view.js'
  const result = await call('patch',{base:version('display()'),patch:patch(path,'@@\n-display()\n+draw()\n')},'layout') as {change:Row}
  assert.equal(result.change.variants?.length,2)
  assert.equal((await call('loadSource',{implementation}) as LoadedSource).js,'draw()')
  await app.execute('local','undo',{id:result.change.id},'back')
  assert.equal((await call('loadSource',{implementation}) as LoadedSource).js,'display()')
})

test('a Codex reversal has a visible diff, receipt and Retry evidence tied to the original',async t => {
  const {app,send,job,control,call,agent} = await local(t,{[path]:body})
  const user = await app.execute('local','editText',{path,base:version(body),text:'Changed'},'manual') as {change:Row}
  await send('back','discussion')
  const undo = await call('undo',{id:user.change.id},'reverse') as {change:Row}
  const {attempt,changes} = await job('back')
  assert.deepEqual(changes,[undo.change.id])
  const snapshot = await call('snapshot') as {history:Row[]}
  assert.equal(snapshot.history[0].inverse,user.change.id)
  assert.equal(snapshot.history[0].state,'Undone')
  const diff = await call('detail',{id:changes[0]}) as {before:string,after:string}[]
  assert.equal(diff[0].before,'Changed')
  assert.equal(diff[0].after,body)
  await agent({action:'stop',id:'back',attempt})
  await agent({action:'retry',id:'back',attempt})
  assert.match(control.turn.prompt,/"op":"reverse"/)
  await app.execute('local','redo',{id:undo.change.inverse},'manual-redo')
  assert.equal(String(app.workspace.store.read(path)),'Changed')
})

test('undo repairs new citations while preserving links that were originally unresolved',async t => {
  const prior = 'See [[Notes]] and later [[Next]].'
  const {send,call,app,chat,put} = await local(t,{[path]:body,'.space/chats/read.md':writeTranscript({
    id:'read',title:'Reading',messages:[{role:'assistant',id:'m',text:prior}]
  })})
  await send('move')
  const result = await call('move',{path,to:'Next.md',rev:version(body)},'next') as {change:Row}
  const moved = await chat('read')
  moved.messages.push({role:'assistant',id:'late',text:'Later [[Next]].'})
  put('.space/chats/read.md',writeTranscript(moved))
  await app.execute('user','undo',{id:result.change.id},'restore')
  assert.deepEqual((await chat('read')).messages.map(m => m.text),[prior,'Later [[Notes]].'])
})

test('folder cursors detect changes between pages and preserve processed flags on rescan',async t => {
  const files = Object.fromEntries(Array.from({length:201},(_,i) => ['Inbox/'+i+'.md','Original']))
  const {send,call} = await local(t,files)
  await send('organize')
  const folder = 'Inbox'
  type Inventory = {items:{path:string,rev:string,processed:boolean}[],next:unknown}
  const page = await call('files',{inventory:true,folder}) as Inventory
  assert.equal(page.items.length,200)
  const {path,rev} = page.items[0]
  await call('processed',{path:page.items[1].path,rev})
  const last = await call('files',{inventory:true,folder,cursor:page.next}) as Inventory
  assert.equal(last.items.length,1)
  await call('move',{path,to:'Sorted.md',rev},'sort')
  await assert.rejects(call('files',{inventory:true,folder,cursor:page.next}),/inventory changed/)
  const fresh = await call('files',{inventory:true,folder}) as Inventory
  assert.ok(fresh.items.some(item => item.processed))
  assert.ok(fresh.items.some(item => item.path === last.items[0].path))
})
