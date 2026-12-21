import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { windowTest } from './browser.ts'
import { controller, helpers, local } from './control.ts'
import type { ViewState } from '../shared/bridge.ts'
import type { Command, Note, Result } from '../shared/api.ts'
import type { LoadedSource } from '../shared/views.ts'
import type { Row } from '../shared/model.ts'
import { writeTranscript } from '../shared/search.ts'
import { defaults } from '../shared/tasks.ts'
import { rev } from '../server/store.ts'

const filters = {...defaults,date:'Any date'}
const transcript = writeTranscript({id:'c',title:'Trip',messages:[{role:'user',id:'m',text:'Question'}]})
const path = 'Projects/Apartment.md'
const books = 'Books/Reading List.md'
const files = {[path]:'# Apartment\n- [ ] Order samples\n',[books]:'- [ ] Dune — Frank Herbert\n',
  'Plan.md':'# Plan\n\nPlanning',
  'Daily.view.md':'# Daily\n- View: tasks\n- Source: ./\n- Due date: Today\n- Status: Open\n- Group by: Note\n',
  '.space/chats/c.md':transcript}

type State = {revision:number,active:number,tabs:{id:string,edit:boolean,path:string,selection?:number[]}[],
  custom?:ViewState & {instance:string}}
test('the private catalog controls every browser command with an acknowledgment and invokes two live views',async t => {
  const control = controller()
  const {service,page,file,button,read} = await windowTest(t,files,{},control.driver)
  let window = ''
  page.on('request',req => { if (req.url().endsWith('/api')) window = req.postDataJSON().window })
  await file('Plan').click()
  await button('Edit Markdown').waitFor()
  const {send} = helpers(service,()=>window)
  await send('commands')
  const call = (action:string,args:Record<string,unknown>={},op?:string) => control.turn.call({action,args,op})
  const inspect = () => call('inspect') as Promise<State>
  const discovery = await call('actions') as {name:string,args:{oneOf:{properties:{action:{const:string}}}[]}}[]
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
  assert.ok('error' in (await call('command',{revision:editing.revision,action:'history',args:{}}) as object))
  await command('read')
  await command('activate',{id:support.tabs[1].id})
  await command('reorder',{id:support.tabs[1].id,before:support.tabs[0].id})
  await command('close',{id:support.tabs[1].id})
  await command('history')
  await command('back')
  await command('forward')
  await command('files',{show:false})
  await command('folder',{path:'Projects'})
  await command('setWidth',{panel:'files',width:225})
  await command('space',{show:true})
  await command('chat',{show:true})
  await command('conversation',{conversation:'c',message:'m'})
  await command('pin',{path})
  await command('chat',{show:false})
  await command('tasks')
  await command('filters',{filters})
  await command('open',{path:'Daily.view.md'})
  await command('resetFilters')
  await command('builtInTasks')
  await command('search',{query:'Apartment'})
  await page.getByRole('combobox',{name:'Search Space'}).press('Escape')
  await page.getByRole('dialog',{name:'Search Space'}).waitFor({state:'detached'})
  for (let n=0;n<50 && 'search' in await inspect();n++) await page.waitForTimeout(20)
  await command('temporary',{view:{name:'Custom',implementation:'temporary',settings:{},
    source:{api:1,html:'<p>Ready</p>',css:'',js:''}}})
  const frame = page.frameLocator('iframe')
  await frame.getByText('Ready').waitFor()
  await command('example',{implementation:'bookshelf'})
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
  await command('example',{implementation:'overview'})
  await frame.getByText('Order samples',{exact:false}).first().waitFor()
  await invoke(/^task0.*complete/i,'finish')
  await frame.getByText(/No open tasks/).waitFor()
  assert.match(read(path),/\[x\]/)
  assert.deepEqual(service.workspace.history.rows().map(r => r.assignment),['commands','commands'])
})

test('all shared data actions can run in a current attempt and approvals stay with the user',async t => {
  const {call,app,job,agent,send} = await local(t,files)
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
  await use('retryIndex')
  await use('search',{query:'samples'})
  await use('tasks',{filters,timezone:'UTC'})
  await use('sources')
  await use('references',{path})
  await use('installInstructions',{},'install')
  await use('transcript',{conversation:'c'})
  await use('pin',{path})
  await use('document',{path,base:revision(path)})
  await use('enumerate',{folder:'Projects'})
  await use('processed',{path,rev:revision(path)})
  await use('mkdir',{path:'Images'},'images')
  await use('icon',{path:'Images',icon:'Book'},'icon')
  const image = 'Images/Cover.png'
  await use('upload',{path:image,base64:'AQID'},'cover')
  await use('resource',{path:image,base:revision(image)})
  const note = 'Story.md'
  await use('save',{path:note,text:'![Cover]('+image+')',base:'absent'},'story')
  await use('attachment',{path:image,note})
  await use('move',{path:note,to:'Book.md',base:revision(note)},'title')
  const current = await use('read',{path}) as Note
  const change = await use('task',{path,base:current.rev,box:current.text.indexOf('['),edit:{done:true}},'done') as {change:Row}
  await use('detail',{id:change.change.id})
  await use('undo',{id:change.change.id},'undo')
  await use('redo',{id:change.change.id},'redo')
  await use('saveView',{path:'Tasks.view.md',filters},'tasks')
  await use('readView',{path:'Tasks.view.md'})
  const implementation = 'overview'
  const view = await use('example',{implementation}) as {settings:object,source:object}
  await use('saveCustom',{path:'Desk.view.md',implementation,source:view.source,settings:view.settings},'overview')
  const {api,html,css,js,rev:base} = await use('loadSource',{implementation}) as LoadedSource
  await use('updateSource',{implementation,base,source:{api,html,js,css:css+'\np {}'}},'layout')
  await use('patch',{base:revision('Book.md'),patch:'*** Begin Patch\n*** Update File: Book.md\n@@\n ![Cover](Images/Cover.png)\n+Read now\n*** End Patch'},'update')
  await use('batch',{items:[{action:'read',args:{path}}]})
  const approval = use('delete',{path:'Book.md',base:revision('Book.md')},'delete')
  await setImmediate()
  const pending = await job('data')
  assert.ok(pending.deletion)
  await agent({action:'approve',id:'data',attempt:pending.attempt,token:pending.deletion.token,allow:true})
  await approval
  const clarify = use('ask',{question:'Where to file?'})
  await agent({action:'answer',id:'data',attempt:pending.attempt,text:'On the desk'})
  assert.equal(await clarify,'On the desk')
  const source = Buffer.from('Group')
  app.workspace.execute('save',{path:'Independent.md',base:'absent',text:source.toString()},'prior',{window:'other',assignment:'prior'})
  app.workspace.execute('save',{path:'Independent.md',base:rev(source),text:'Changed'},'prior-edit',{window:'other',assignment:'second'})
  const undo = await use('undoGroup',{assignment:'second'},'group-back') as Result
  assert.ok('change' in undo)
  await use('redoGroup',{assignment:'second'},'group-forward')
  assert.deepEqual(covered,names)
})
