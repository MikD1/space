import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { setTimeout as pause } from 'node:timers/promises'
import { start } from '../server/http.ts'
import { Workspace } from '../server/workspace.ts'
import { asQuery, type Filters, todayIn } from '../shared/tasks.ts'
import type { Row } from '../shared/model.ts'
import type { CustomView } from '../shared/views.ts'
import type { SearchResult, TasksResult } from '../shared/search.ts'
import type { Snapshot } from '../shared/api.ts'

const path = 'Projects/Home/Apartment.md'
const startTime = '2026-12-30T21:15:00Z'
const nextYear = '2026-12-31T21:15:00Z'
const timezone = 'Europe/Moscow'
const defaults: Filters = {folder:'',date:'Today',status:'Open',group:'Note'}
const filters = {...defaults,folder:'Projects'}
const text = [
  '- [ ] Before headings', '',
  '### Kitchen',
  '- [ ] Choose a faucet 📅 2026-12-31  ',
  '- [ ] Choose a faucet 📅 2026-12-31  ',
  '- [X] Installed 📅 2026-12-31',
  '- [ ] Invalid 📅 2026-02-29',
  '- [ ] Not a suffix 📅 2026-12-31 for review',
  '```', '- [ ] Skip example 📅 2026-12-31', '```', ''
].join('\r\n')

function folder(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(),'space-tasks-'))
  t.after(() => rmSync(root,{recursive:true,force:true}))
  mkdirSync(join(root,'Projects/Home'),{recursive:true})
  writeFileSync(join(root,path),text)
  writeFileSync(join(root,'Other.md'),'- [ ] Other task 📅 2026-12-31')
  return root
}

test('calendar uses browser zone at midnight and across a DST transition', () => {
  assert.equal(todayIn('UTC',startTime),'2026-12-30')
  assert.equal(todayIn(timezone,startTime),'2026-12-31')
  assert.equal(todayIn(timezone,nextYear),'2027-01-01')
  assert.equal(asQuery({filters:{...filters,date:'Tomorrow'},timezone,now:startTime}).date,'2027-01-01')
  assert.equal(asQuery({filters:{...filters,date:'Tomorrow'},timezone:'America/New_York',
    now:'2026-03-08T05:30:00Z'}).date,'2026-03-09')
  assert.throws(() => todayIn('Invalid/Timezone'))
})

test('task identity survives a lost reply. Checkbox undo preserves later edits on the same line', t => {
  const root = folder(t), actor = {window:'test'}
  let app = new Workspace(root)
  const box = text.lastIndexOf('[ ] Choose')
  const args = {path,base:app.store.revision(path),box,edit:{postpone:true}}
  const submit = () => app.execute('task',args,'delay',actor) as {change:Row}
  submit()
  app = new Workspace(root)
  const {change} = submit()
  const changed = text.slice(0,box) + text.slice(box).replace('2026-12-31','2027-01-01')
  assert.equal(String(app.store.read(path)),changed)
  assert.equal(app.history.rows().length,1)
  assert.throws(() => app.execute('task',args,'stale',actor),/source changed/)
  assert.throws(() => app.execute('task',{...args,box:3},'delay',actor),/reused/)
  app.execute('undo',{id:change.id},'restore',actor)
  assert.equal(String(app.store.read(path)),text)
  function edit(box:number,edit:object) {
    return app.execute('task',{path,base:app.store.revision(path),box,edit},randomUUID(),actor) as {change:Row}
  }
  assert.throws(() => edit(text.indexOf('[ ] Skip'),{done:true}))
  assert.throws(() => edit(text.indexOf('[X]'),{postpone:true}))
  assert.throws(() => edit(text.indexOf('[ ] Invalid'),{postpone:true}))
  assert.throws(() => edit(box,{due:'2026-02-29'}))
  const checked = edit(box,{done:true})
  edit(box,{due:'2027-01-01'})
  app.execute('undo',{id:checked.change.id},'uncheck',actor)
  assert.equal(String(app.store.read(path)),changed)
  edit(box,{due:null})
  assert.equal(String(app.store.read(path)),changed.replace(' 📅 2027-01-01',''))
})

test('relative task variants are portable, independent and repaired with the source folder', t => {
  const root = folder(t), actor = {window:'test'}
  const app = new Workspace(root)
  const variant = 'Today.view.md', other = 'Other.view.md'
  const run = <T>(action:string,args:object) => app.execute(action,args,randomUUID(),actor) as T
  const read = (path:string) => run<CustomView>('readView',{path})
  run('saveView',{path:variant,implementation:'tasks',settings:filters})
  run('saveView',{path:other,implementation:'tasks',settings:{...defaults,group:'Heading',date:'Any date'}})
  run('saveTabs',{targets:['view:tasks','file:'+variant,'file:'+other],active:1})
  assert.throws(() => run('saveView',{path:'TODAY.view.md',implementation:'tasks',settings:filters}))
  assert.throws(() => run('saveView',{path:'../Invalid.view.md',implementation:'tasks',settings:filters}))
  assert.throws(() => run('saveView',{path:'Invalid.view.md',implementation:'tasks',settings:{...defaults,folder:'.space'}}))
  const source = readFileSync(join(root,variant),'utf8')
  assert.equal(source,'- View: tasks\n- Settings: ' + JSON.stringify(filters) + '\n')
  assert.ok(!source.includes('2026-12-31') && !source.includes(root))
  const {change} = run<{change:Row}>('move',{path:'Projects',base:'dir',to:'Old projects'})
  assert.equal(read(variant).settings.folder,'Old projects')
  assert.equal(read(other).settings.folder,'')
  run('undo',{id:change.id})
  assert.deepEqual(read(variant).settings,filters)
  const hidden = run<{change:Row}>('move',{path:'Projects',base:'dir',to:'.space/Archive'})
  assert.equal(read(variant).settings.folder,'.space/Archive')
  run('undo',{id:hidden.change.id})
  assert.deepEqual(read(variant).settings,filters)
  run('move',{path:variant,base:app.store.revision(variant),to:'Daily.view.md'})
  assert.equal(read('Daily.view.md').name,'Daily')
  assert.deepEqual(run<Snapshot>('snapshot',{}).tabs,{targets:['view:tasks','file:Daily.view.md','file:'+other],active:1})
  const {token} = run<{token:string}>('delete',{path:other,base:app.store.revision(other)})
  assert.equal(read(other).settings.group,'Heading')
  const removed = run<{change:Row}>('confirm',{token})
  assert.equal(app.store.read(other),null)
  run('undo',{id:removed.change.id})
  assert.equal(read(other).settings.group,'Heading')
  assert.equal(String(app.store.read(path)),text)
})

async function client(t: TestContext, root:string) {
  const app = await start(root,0)
  t.after(() => app.close())
  async function post(data?:object) {
    const response = await fetch(app.url + (data ? '/api' : '/api/session'),{
      method:'POST', headers:{Origin:app.url,'Content-Type':'application/json'}, body:JSON.stringify(data ?? {})
    })
    const body = await response.json()
    if (!response.ok) throw Error(body.error)
    return body
  }
  const {session,window} = await post()
  const call = async <T>(action:string,args:object) =>
    (await post({session,window,action,args,op:randomUUID()})).result as T
  async function tasks(overrides:object={}, now=startTime,more:object={}) {
    for (let attempt=0;attempt<80;attempt++) {
      const result = await call<TasksResult>('tasks',{filters:{...filters,...overrides},timezone,now,...more})
      if (!result.coverage.partial) return result.items
      await pause(25)
    }
    throw Error('Index did not reach full coverage')
  }
  const events = app.url.replace('http:', 'ws:') + '/events?' + new URLSearchParams({session,window})
  return {app,call,tasks,events}
}

test('HTTP queries support daily filters, source context, index refresh and saved Today after restart', async t => {
  const root = folder(t)
  const {app,call,tasks} = await client(t,root)
  const initial = await tasks()
  assert.equal(initial.length,2)
  assert.ok(initial.every(row => row.heading === 'Kitchen' && row.path === path && !row.done))
  assert.equal((await tasks({folder:''})).length,3)
  assert.equal((await tasks({status:'Completed'})).length,1)
  assert.equal((await tasks({date:'Any date'},startTime,{due:'2026-12-31'})).length,2)
  assert.equal((await tasks({date:'No due date'})).length,3)
  assert.equal((await tasks({date:'Any date',status:'All tasks'})).length,6)
  assert.equal((await tasks({date:'Any date'},startTime,{note:path,heading:'Kitchen'})).length,4)
  assert.equal((await tasks({date:'Any date'},startTime,{heading:''}))[0].text,'Before headings')
  const view = 'Daily.view.md'
  await call('saveView',{path:view,implementation:'tasks',settings:filters})
  const {box,rev} = initial[1]
  await call('task',{path,base:rev,box,edit:{postpone:true}})
  assert.equal((await tasks()).length,1)
  assert.equal((await tasks({date:'Tomorrow'})).length,1)
  assert.equal((await call<SearchResult>('search',{query:'2027-01-01'})).items[0].path,path)
  await app.close()
  writeFileSync(join(root,'Projects/Later.md'),'- [ ] Added while offline 📅 2027-01-01')
  const next = await client(t,root)
  const saved = await next.call<CustomView>('readView',{path:view})
  assert.equal((await next.tasks(saved.settings,nextYear)).length,2)
  assert.equal((await next.tasks(saved.settings,nextYear,{limit:1})).length,1)
  assert.equal((await next.call<SearchResult>('search',{query:'- View: tasks'})).items.length,0)
})

test('index notifications and both queries follow a move across the hidden folder boundary', async t => {
  const root = folder(t)
  const {app,call,tasks,events} = await client(t,root)
  const socket = new WebSocket(events,{origin:app.url})
  const initial = await once(socket,'message')
  assert.equal(JSON.parse(initial[0].toString()).type,'refresh')
  const rows = await tasks()
  let notified = false
  socket.on('message', data => {
    if (JSON.parse(data.toString()).type === 'index') notified = true
  })
  const {change} = await call<{change:Row}>('move',{path,base:rows[0].rev,to:'.space/Sources/Apartment.md'})
  const lookup = () => call<SearchResult>('search',{query:'Choose a faucet'})
  const all = {folder:'',date:'Any date',status:'All tasks'}
  assert.equal((await tasks(all)).length,1)
  assert.equal((await lookup()).items.length,0)
  assert.ok(notified)
  await call('undo',{id:change.id})
  assert.equal((await tasks(all)).length,7)
  const hits = (await lookup()).items
  assert.equal(hits.length,2)
  assert.equal(hits[0].path,path)
  socket.close()
})

test('undo and redo leave a different task at the same checkbox position intact', t => {
  for (const redo of [false,true]) {
    const root = folder(t), actor = {window:'test'}
    const original = '- [ ] Buy tools 📅 2028-07-26\n'
    writeFileSync(join(root,path),original)
    const app = new Workspace(root)
    const {change} = app.execute('task',{path,base:app.store.revision(path),box:2,edit:{done:true}},'done',actor) as {change:Row}
    if (redo) app.execute('undo',{id:change.id},'undo',actor)
    const other = redo ? '- [ ] Sell house\n- [x] Buy tools\n' : '- [x] Sell house 📅 2029-03-26\n' + original
    writeFileSync(join(root,path),other)
    app.poll()
    app.execute(redo ? 'redo' : 'undo',{id:change.id},'reverse',actor)
    assert.equal(String(app.store.read(path)),other)
    assert.equal(app.history.findOp('done')?.state,'Kept')
  }
})
