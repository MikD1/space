import test from 'node:test'
import assert from 'node:assert/strict'
import { windowTest } from './browser.ts'
import { controller, helpers, local } from './control.ts'
import type { ViewState } from '../shared/bridge.ts'
import type { Command, FileListResult, FileStat, ReadTextResult, Result } from '../shared/api.ts'
import { serializeMetadata, type LoadedSource } from '../shared/views.ts'
import type { Row } from '../shared/model.ts'
import { writeTranscript } from '../shared/search.ts'
import { readingFixture, projectFixture } from './view-fixtures.ts'
import { rev } from '../server/store.ts'

const defaults = {folder:'',date:'Today',status:'Open',group:'Note'}
const filters = {...defaults,date:'Any date'}
const transcript = writeTranscript({id:'c',title:'Trip',messages:[{role:'user',id:'m',text:'Question'}]})
const path = 'Projects/Apartment.md'
const books = 'Books/Reading List.md'
const files = {[path]:'# Apartment\n- [ ] Order samples\n',[books]:'- [ ] Dune — Frank Herbert\n',
  'Plan.md':'# Plan\n\nPlanning',
  'Daily.view.md':'- View: tasks\n- Settings: '+JSON.stringify(defaults)+'\n',
  '.space/chats/c.md':transcript}

type State = {revision:number,active:number,expandedFolders:number,folder?:string,
  tabs:{id:string,edit:boolean,path:string,selection?:number[]}[],
  custom?:ViewState & {instance:string}}
test('the private catalog controls every browser command with an acknowledgment and invokes two live views',async t => {
  const control = controller()
  const {service,page,file,button,read} = await windowTest(t,{
    ...files,...readingFixture().files,...projectFixture(),
    '.space/views/custom/view.md':serializeMetadata({name:'Custom',implementation:'custom',settings:{}}),
    '.space/views/custom/index.html':'<p>Ready</p>',
    '.space/views/custom/styles.css':'',
    '.space/views/custom/view.js':''
  },{},control.driver)
  let window = ''
  page.on('request',req => { if (req.url().endsWith('/api')) window = req.postDataJSON().window })
  // The reader renders before navigation finishes saving the active tab.
  const saved = page.waitForResponse(res => res.url().endsWith('/api') &&
    res.request().postDataJSON().action === 'saveTabs')
  await file('Plan').click()
  await (await saved).finished()
  await button('Edit Markdown').waitFor()
  const {send} = helpers(service,()=>window)
  await send('commands')
  const call = (action:string,args:Record<string,unknown>={},op?:string) => control.turn.call({action,args,op})
  const inspect = () => call('inspect') as Promise<State>
  const discovery = await call('actions',{names:['command']}) as {name:string,args:{oneOf:{properties:{action:{const:string}}}[]}}[]
  const all = new Set(discovery.find(row => row.name==='command')!.args.oneOf.map(a => a.properties.action.const))
  const covered = new Set<string>()
  async function command(action:Command['action'],args:object={}) {
    const {revision} = await inspect()
    const result = await call('command',{revision,action,args}) as State
    assert.ok(result.tabs,JSON.stringify(result))
    covered.add(action)
    return result
  }
  const editing = await command('edit')
  const support = await command('open',{path,newTab:true})
  assert.equal(support.tabs.length,2)
  assert.ok(support.tabs[0].edit)
  assert.equal(support.active,0)
  assert.equal(support.expandedFolders,0)
  assert.ok('error' in (await call('command',{revision:editing.revision,action:'history',args:{}}) as object))
  await command('read')
  const project = await command('activate',{id:support.tabs[1].id})
  assert.equal(project.expandedFolders,1)
  await command('reorder',{id:support.tabs[1].id,before:support.tabs[0].id})
  await command('close',{id:support.tabs[1].id})
  const blank = await command('newTab')
  assert.equal(blank.active,1)
  assert.equal(blank.tabs[1].path,':blank')
  assert.equal(blank.tabs[0].path,'Plan.md')
  const chat = await command('chat',{show:true})
  const pin = await call('command',{revision:chat.revision,action:'pin',args:{path:':blank'}}) as {error:string}
  assert.match(pin.error,/Markdown note/)
  assert.equal(await button('Unpin note').count(),0)
  const opened = await command('open',{path:books})
  assert.equal(opened.tabs.length,2)
  assert.equal(opened.tabs[1].id,blank.tabs[1].id)
  assert.equal(opened.tabs[1].path,books)
  await command('close',{id:blank.tabs[1].id})
  await command('history')
  await command('back')
  await command('forward')
  await command('files',{show:false})
  const folder = await command('folder',{path:'Projects'})
  assert.equal(folder.folder,'Projects')
  const history = await command('history')
  assert.equal(history.folder,'Projects')
  const collapsed = await command('setFolders',{expand:false})
  assert.equal(collapsed.expandedFolders,0)
  assert.ok(collapsed.revision > history.revision)
  assert.ok('error' in (await call('command',{revision:history.revision,action:'setFolders',args:{expand:true}}) as object))
  const expanded = await command('setFolders',{expand:true})
  assert.equal(expanded.expandedFolders,2)
  const hidden = await call('command',{revision:expanded.revision,action:'folder',args:{path:'Incoming'}}) as {error:string}
  assert.match(hidden.error,/Folder unavailable/)
  const note = await command('open',{path})
  assert.equal(note.folder,undefined)
  await command('setWidth',{panel:'files',width:225})
  await command('space',{show:true})
  await command('chat',{show:true})
  await command('conversation',{conversation:'c',message:'m'})
  await command('pin',{path})
  await command('chat',{show:false})
  const panels = await page.evaluate(() => {
    const key = Object.keys(localStorage).find(name => name.startsWith('space:panels:'))!
    return JSON.parse(localStorage.getItem(key)!)
  })
  assert.equal(panels.files,true)
  assert.equal(panels.filesWidth,225)
  assert.equal(panels.chat,false)
  const frame = page.frameLocator('iframe')
  const date = frame.getByRole('combobox',{name:'Due date',exact:true})
  await command('view',{implementation:'tasks',settings:{...filters,folder:'Projects'}})
  await frame.getByRole('button',{name:'Order samples',exact:true}).waitFor()
  assert.equal(await date.inputValue(),'Any date')
  await command('viewSettings',{settings:{...filters,date:'Tomorrow'}})
  await frame.getByText('No tasks match these filters.').waitFor()
  assert.equal(await date.inputValue(),'Tomorrow')
  await command('open',{path:'Daily.view.md'})
  await frame.getByRole('button',{name:'Restore saved filters'}).waitFor()
  await command('viewSettings',{settings:filters})
  await frame.getByRole('button',{name:'Order samples',exact:true}).waitFor()
  await command('resetViewSettings')
  await frame.getByText('No tasks match these filters.').waitFor()
  assert.equal(await date.inputValue(),'Today')
  await command('search',{query:'Reading list',group:'Views'})
  await page.getByRole('option',{name:'Reading list',exact:true}).waitFor()
  assert.equal(await button('Views').getAttribute('aria-pressed'),'true')
  await page.getByRole('combobox',{name:'Search Space'}).press('Escape')
  await page.getByRole('dialog',{name:'Search Space'}).waitFor({state:'detached'})
  for (let n=0;n<50 && 'search' in await inspect();n++) await page.waitForTimeout(20)
  assert.ok(!all.has('temporary') && !all.has('example'))
  await command('view',{implementation:'custom'})
  await frame.getByText('Ready').waitFor()
  await command('view',{implementation:'reading'})
  await frame.getByText('1 book').waitFor()
  assert.equal(service.workspace.history.rows().length,0)
  assert.deepEqual(covered,all)
  async function invoke(match:RegExp,op:string) {
    const {revision,custom} = await inspect()
    const binding = custom!.actions.find(a => match.test(a.name))!
    const args = {revision,instance:custom!.instance,name:binding.name,args:binding.args}
    await call('invokeView',args,op)
    await assert.rejects(call('invokeView',args,op+'again'))
  }
  await invoke(/^book0\.read$/,'book')
  assert.match(read(books),/\[x\]/)
  await command('view',{implementation:'groups'})
  await frame.getByText('Order samples',{exact:false}).first().waitFor()
  await invoke(/^task0.*complete/i,'finish')
  await frame.getByText(/No open tasks/).waitFor()
  assert.match(read(path),/\[x\]/)
  assert.deepEqual(service.workspace.history.rows().map(r => r.assignment),['commands','commands'])
})

test('all shared data actions run in a current attempt and only questions wait for input',async t => {
  const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64')
  const temporary = 'Incoming/cover.gif'
  const {call,app,job,agent,send,control} = await local(t,{...files,[temporary]:gif},async () => ({data:gif,mediaType:'image/gif'}))
  await send('data','c')
  const names = new Set((await call('actions') as {name:string}[]).map(row => row.name))
  const covered = new Set(['actions','command','inspect','invokeView'])
  const use = async (action:string,args:Record<string,unknown>={},op?:string) => {
    const result = await call(action,args,op)
    covered.add(action)
    return result
  }
  const revision = (path:string) => app.workspace.store.revision(path)
  await use('snapshot')
  const {ref:input} = await use('stat',{path:temporary}) as FileStat
  const range = await use('read',{...input,as:'bytes'}) as {base64:string}
  assert.equal(range.base64,gif.toString('base64'))
  await use('create',{path:'Saved.gif',from:input},'keep')
  const done = await use('processed',input)
  const cleared = await control.turn.call({action:'cleanupIncoming',args:{items:[done],results:[]},op:'clear',requested:true})
  assert.deepEqual(cleared,[{path:temporary,status:'removed'}])
  covered.add('cleanupIncoming')
  const choice = {model:'test-model',effort:'low'}
  app.workspace.models = [{model:choice.model,displayName:'Test',isDefault:true,defaultEffort:'low',efforts:['low']}]
  const settings = await use('modelSettings') as {base:string}
  const selection = {scope:'chat',base:settings.base,choice}
  await assert.rejects(call('setModel',selection),/stable op/)
  const selected = await use('setModel',selection,'default') as {change:Row}
  assert.equal(selected.change.assignment,'data')
  assert.equal(selected.change.origin,'Codex')
  assert.equal((await call('setModel',selection,'default') as {change:Row}).change.id,selected.change.id)
  await use('chatModel',{previous:null,choice})
  await use('chatModel',{previous:choice,choice:null})
  await use('retryIndex')
  await use('search',{query:'samples'})
  await use('tasks',{filters,timezone:'UTC'})
  await use('sources')
  const links = await use('links',{source:path}) as {items:unknown[]}
  assert.deepEqual(links.items,[])
  await use('references',{path})
  await use('transcript',{conversation:'c'})
  await use('pin',{path})
  await use('document',{path,rev:revision(path)})
  await use('files',{folder:'Projects',inventory:true})
  await use('processed',{path,rev:revision(path)})
  await use('mkdir',{path:'Images'},'images')
  await use('icon',{path:'Images',icon:'Book'},'icon')
  const image = 'Images/Cover.png'
  await use('create',{path:image,from:{base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='}},'cover')
  const album = await use('files',{folder:'Images'}) as FileListResult
  assert.deepEqual(album.errors,[])
  assert.deepEqual(album.items.map(item => [item.path,item.type]),[[image,'image']])
  const poster = await use('downloadAttachment',{url:'https://example.invalid/art',name:'Poster.gif'},'poster') as {change:Row}
  assert.match(poster.change.paths[0],/\/Poster\.gif$/)
  await use('read',{path:image,rev:revision(image),as:'bytes'})
  const note = 'Story.md'
  const csv = 'Projects/Expenses.csv'
  await use('create',{path:csv,from:{text:'Amount\n009'}},'expenses')
  const table = await use('csv',{path:csv}) as {rev:string,rows:string[][]}
  assert.deepEqual(table.rows,[['009']])
  await use('editCsv',{path:csv,base:table.rev,edit:{kind:'set',row:0,column:0,value:'010'}},'amount')
  assert.equal((await use('read',{path:csv}) as ReadTextResult).text,'Amount\n010')
  const {rev:initialRev} = await use('create',{path:note,from:{text:'Draft'}},'draft') as {rev:string}
  await use('replace',{path:note,rev:initialRev,from:{text:'![Cover]('+image+')'}},'story')
  await use('attachment',{path:image})
  await use('csvLinks',{source:csv,missing:true})
  await use('move',{path:note,to:'Book.md',rev:revision(note)},'title')
  const current = await use('read',{path}) as ReadTextResult
  const change = await use('task',{path,base:current.ref.rev,box:current.text.indexOf('['),edit:{done:true}},'done') as {change:Row}
  await use('detail',{id:change.change.id})
  await use('undo',{id:change.change.id},'undo')
  await use('redo',{id:change.change.id},'redo')
  const restored = await use('restore',{id:change.change.id,source:path,side:'before',path,base:revision(path)},'restore') as {change:Row}
  assert.equal(restored.change.assignment,'data')
  assert.equal(app.workspace.store.read(path)?.toString(),current.text)
  await use('saveView',{path:'Tasks.view.md',implementation:'tasks',settings:filters},'tasks')
  await use('readView',{path:'Tasks.view.md'})
  const implementation = 'desk'
  const views = await use('views') as {implementation:string}[]
  assert.deepEqual(views.map(view => view.implementation).sort(),['graph','tasks'])
  const initial = await use('resolveView',{implementation:'tasks'}) as {name:string}
  assert.equal(initial.name,'Tasks')
  const view = await use('example',{implementation:'tasks'}) as {settings:object,source:object}
  await use('saveCustom',{path:'Desk.view.md',implementation,source:view.source,settings:view.settings},'desk')
  const {api,html,css,js,rev:base} = await use('loadSource',{implementation}) as LoadedSource
  await use('updateSource',{implementation,base,source:{api,html,js,css:css+'\np {}'}},'layout')
  await use('patch',{base:revision('Book.md'),patch:'*** Begin Patch\n*** Update File: Book.md\n@@\n ![Cover](Images/Cover.png)\n+Read now\n*** End Patch'},'update')
  await use('batch',{items:[{action:'read',args:{path}}]})
  const removed = await use('delete',{path:'Book.md',rev:revision('Book.md')},'delete') as Result
  assert.ok('change' in removed)
  assert.equal(removed.change.action,'delete')
  assert.equal(revision('Book.md'),'absent')
  assert.equal((await job('data')).status,'running')
  const clarify = use('ask',{question:'Where to file?'})
  const {attempt,questionId,status} = await job('data')
  assert.equal(status,'waiting')
  await agent({action:'answer',id:'data',attempt,questionId:questionId!,text:'On the desk'})
  assert.equal(await clarify,'On the desk')
  const source = Buffer.from('Group')
  await app.workspace.execute('create',{path:'Independent.md',from:{text:source.toString()}},'prior',{window:'other',assignment:'prior',attempt:'first'})
  await app.workspace.execute('replace',{path:'Independent.md',rev:rev(source),from:{text:'Changed'}},'prior-edit',{window:'other',assignment:'second',attempt:'next'})
  const undo = await use('undoGroup',{assignment:'second'},'group-back') as Result
  assert.ok('change' in undo)
  await use('redoGroup',{assignment:'second'},'group-forward')
  assert.deepEqual(covered,names)
})

test('an in-flight open loses authority on manual navigation or Stop',async t => {
  const control = controller()
  const {page,file,tab,service} = await windowTest(t,{...files,'Third.md':'# Third','Fourth.md':'# Fourth'}, {},control.driver)
  let window = ''
  page.on('request',req => { if (req.url().endsWith('/api')) window = req.postDataJSON().window })
  await file('Third').click()
  await file('Plan').click({modifiers:['Control']})
  await tab('Plan').waitFor()
  const {send,agent,job} = helpers(service,()=>window)
  await send('wait')
  for (const [i,path] of ['Fourth.md','Projects/Apartment.md'].entries()) {
    const started = Promise.withResolvers<void>(), finish = Promise.withResolvers<void>()
    await page.route('**/api',async route => {
      const body = route.request().postDataJSON()
      if (body.action !== 'read' || body.args.path !== path) return route.fallback()
      started.resolve()
      await finish.promise
      await route.fallback()
    })
    const {revision} = await control.turn.call({action:'inspect',args:{}}) as State
    const action = control.turn.call({action:'command',args:{revision,action:'open',args:{path}}})
    await started.promise
    if (i===0) {
      await tab('Third').click()
      await page.getByRole('heading',{name:'Third'}).waitFor()
      finish.resolve()
      assert.match((await action as {error:string}).error,/Window changed/)
    } else {
      const rejected = assert.rejects(action,/attempt/)
      await agent({action:'stop',id:'wait',attempt:(await job('wait')).attempt})
      await rejected
      finish.resolve()
      await page.waitForTimeout(150)
    }
    assert.equal(await tab('Third').getAttribute('aria-selected'),'true')
    assert.equal(await tab('Plan').count(),1)
  }
})

test('stopping an unacknowledged pin leaves the original conversation intact',async t => {
  const control = controller()
  const {service,page,file,button} = await windowTest(t,files,{},control.driver)
  let window = ''
  page.on('request',req => { if (req.url().endsWith('/api')) window = req.postDataJSON().window })
  await file('Plan').click()
  await button('Chat').click()
  await button('Chat history').click()
  await button('Trip').click()
  await page.getByText('Question',{exact:true}).waitFor()
  const {send,agent,job,chat} = helpers(service,()=>window)
  await send('waiting')
  await page.evaluate(() => {
    const send = WebSocket.prototype.send
    WebSocket.prototype.send = function(data) {
      if (typeof data === 'string' && JSON.parse(data).type === 'ack') {
        document.body.dataset.held = 'true'
        setTimeout(() => send.call(this,data),300)
      } else send.call(this,data)
    }
  })
  const {revision} = await control.turn.call({action:'inspect',args:{}}) as State
  const rejected = assert.rejects(control.turn.call({action:'command',args:{revision,action:'pin',args:{path}}}),/attempt/)
  await page.locator('body[data-held=true]').waitFor()
  await agent({action:'stop',id:'waiting',attempt:(await job('waiting')).attempt})
  await rejected
  await page.waitForTimeout(350)
  assert.equal((await chat('c')).pin,undefined)
})
