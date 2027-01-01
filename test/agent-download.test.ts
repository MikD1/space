import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright'
import { rev } from '../server/store.ts'
import type { Row } from '../shared/model.ts'
import { windowTest } from './browser.ts'
import { helpers, local } from './control.ts'
import { fixture } from './fixture.ts'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
const posterFile = {data:png,mediaType:'image/png'}
const args = {url:'https://images.example.invalid/art?id=123',name:'Dune-2021.png'}

test('Chat downloads a poster once and a nested film note displays the local copy after reload',async t => {
  const folder = '.space/attachments/2026-12/'
  const original = folder+'Dune-2021.png'
  const path = folder+'Dune-2021 2.png'
  const note = 'Films/Dune.md'
  const text = '# Dune\n\n![Poster](../'+folder+'Dune-2021%202.png)\n\n[Source](https://example.invalid/film)'
  const driver = fixture([
    {action:'actions',args:{names:['downloadAttachment']},expect:'"requiresOperationId":true'},
    {action:'downloadAttachment',args,op:'poster',requested:true,expect:path},
    {action:'create',args:{path:note,from:{text}},op:'film',requested:true,expect:note},
    {delta:'Poster saved.'}
  ])
  const requests:string[] = []
  const {service,page,button,file,read} = await windowTest(t,{[original]:'existing','Films/Watchlist.md':'# Watchlist'},
    {timezoneId:'America/Los_Angeles'},driver,async url => {requests.push(url); return posterFile})
  await button('Chat').click()
  await button('Connect Codex').click()
  await page.getByLabel('Message Codex').fill('Create a film note for Dune (2021) with the original poster.')
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2027-01-01T00:15:00Z')})
  await button('Send').click()
  await page.getByText('Poster saved.').waitFor()
  t.mock.timers.reset()
  const {agent} = helpers(service,()=>'check')
  await t.waitFor(async () => assert.equal((await agent({action:'status'})).jobs[0].status,'done'))
  const job = (await agent({action:'status'})).jobs[0]
  const {history,store} = service.workspace
  const rows = history.rows().reverse()
  assert.deepEqual(rows.map(row => row.action),['downloadAttachment','create'])
  assert.deepEqual(job.changes,rows.map(row => row.id))
  assert.deepEqual(job.unsolicited,[])
  assert.deepEqual(store.git(['show','HEAD:'+path]),png)
  assert.equal(read(original),'existing')
  assert.equal(read(note),text)
  assert.equal(await file('.space').count(),0)
  await button('Undo all').click()
  for (const target of [note,path]) {
    await page.getByText('Delete '+target+'?').waitFor()
    await button('Delete').click()
  }
  await button('Redo all').waitFor()
  assert.equal(store.read(note),null)
  assert.equal(store.read(path),null)
  assert.equal(read(original),'existing')
  await button('Redo all').click()
  await file('Films').click()
  await file('Dune').click()
  await button('Edit Markdown').waitFor()
  await page.reload()
  const poster = page.getByRole('img',{name:'Poster'})
  assert.equal(await poster.evaluate(async (el:HTMLImageElement) => {
    await el.decode()
    return el.naturalWidth
  }),1)
  assert.match((await poster.getAttribute('src'))!,/^data:image\/png;base64,/)
  assert.deepEqual(requests,[args.url])
})

test('downloaded documents and archives keep their bytes, revisions and relative links through move and undo',async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  await page.setContent('<p>Festival programme</p>')
  const pdf = await page.pdf()
  const csv = Buffer.from('Film,Year\r\nDune,2021\r\n')
  const archive = Buffer.from('504b0506'+'00'.repeat(18),'hex') // Empty ZIP archive.
  const files = new Map([
    ['guide',{data:pdf,mediaType:'application/pdf'}],
    ['list',{data:csv,mediaType:'text/csv'}],
    ['new-list',{data:Buffer.from('Film,Year\nArrival,2016\n'),mediaType:'text/csv'}],
    ['archive',{data:archive,mediaType:'application/zip'}]
  ])
  const origin = 'https://festival.example.invalid/'
  const {app,send,call} = await local(t,{},async url => files.get(url.slice(origin.length))!)
  await send('festival')
  async function save(source:string,name:string) {
    const {change} = await call('downloadAttachment',{url:origin+source,name},source) as {change:Row}
    assert.equal(change.action,'downloadAttachment')
    return change.paths[0]
  }
  const guide = await save('guide','Guide.pdf')
  const list = await save('list','Films.csv')
  const zip = await save('archive','Sources.zip')
  const second = await save('new-list','Films.csv')
  assert.equal(second,list.replace('Films.csv','Films 2.csv'))
  assert.deepEqual(app.workspace.store.read(second),files.get('new-list')!.data)
  const note = 'Films/Festival.md'
  const text = '[Guide](../'+guide+'#page=1) [Films](../'+list+') [Archive](../'+zip+')'
  await call('create',{path:note,from:{text}},'festival-note')
  for (const [path,data] of [[guide,pdf],[list,csv],[zip,archive]] as const) {
    assert.match(path,/^\.space\/attachments\/\d{4}-\d{2}\//)
    const ref = {path,rev:rev(data)}
    assert.partialDeepStrictEqual(await call('read',{...ref,as:'bytes'}),{
      ref,offset:0,size:data.length,base64:data.subarray(0,4096).toString('base64')
    })
    assert.deepEqual(await call('references',{path}),{references:[note]})
    await assert.rejects(call('attachment',{path}),/Expected a local workspace image/)
  }
  assert.partialDeepStrictEqual(await call('document',{path:guide,rev:rev(pdf),page:1}),{text:'Festival programme'})
  assert.partialDeepStrictEqual(await call('document',{path:list,rev:rev(csv)}),{text:csv.toString()})
  const to = 'Films/Programme.pdf'
  const {change} = await call('move',{path:guide,to,rev:rev(pdf)},'move') as {change:Row}
  const {store} = app.workspace
  assert.equal(String(store.read(note)),text.replace('../'+guide,'Programme.pdf'))
  assert.deepEqual(store.read(to),pdf)
  await call('undo',{id:change.id},'restore')
  assert.equal(String(store.read(note)),text)
  assert.deepEqual(store.read(guide),pdf)
  assert.equal(store.read(to),null)
})

test('poster retries reuse the recorded download even after undo and never refetch its URL',async t => {
  let downloads = 0
  const {app,agent,send,job,call} = await local(t,{},async () => {downloads++; return posterFile})
  await send('film')
  await assert.rejects(app.execute('local','downloadAttachment',args,'poster'),/Unknown action/)
  await assert.rejects(call('downloadAttachment',args),/stable op/)
  await assert.rejects(call('downloadAttachment',{...args,name:'../escape.png'},'poster'))
  assert.equal(downloads,0)
  const poster = async (op:string) => (await call('downloadAttachment',args,op) as {change:Row}).change
  const {id,paths:[path]} = await poster('poster')
  assert.equal((await poster('poster')).id,id)
  for (const changed of [{...args,url:args.url+'4'},{...args,name:'Other.png'}])
    await assert.rejects(call('downloadAttachment',changed,'poster'),/Operation ID reused/)
  assert.equal(downloads,1)
  assert.equal(app.workspace.history.rows().length,1)
  assert.ok(!app.workspace.store.git(['log','--format=%B']).includes(args.url))
  const {attempt} = await job('film')
  await agent({action:'stop',id:'film',attempt})
  await agent({action:'retry',id:'film',attempt})
  await call('undo',{id},'undo')
  assert.equal(app.workspace.store.read(path),null)
  assert.partialDeepStrictEqual(await poster('retry'),{id,state:'Undone'})
  assert.equal(app.workspace.store.read(path),null)
  await call('redo',{id},'redo')
  assert.deepEqual(app.workspace.store.read(path),png)
  assert.equal(downloads,1)
})

test('failed or stopped downloads cannot publish a file even if bytes arrive after Stop',{timeout:5000},async t => {
  const started = Promise.withResolvers<AbortSignal>()
  const pending = Promise.withResolvers<typeof posterFile>()
  const {app,send,agent,job,call} = await local(t,{},async (url,signal) => {
    if (url.endsWith('denied')) throw Error('Attachment download blocked.')
    if (url.endsWith('html')) return {data:Buffer.from('<html>Image not available</html>'),mediaType:'image/png'}
    started.resolve(signal)
    return pending.promise
  })
  await send('film')
  for (const suffix of ['denied','html'])
    await assert.rejects(call('downloadAttachment',{...args,url:args.url+suffix},suffix))
  const rejected = assert.rejects(call('downloadAttachment',args,'poster'))
  const signal = await started.promise
  assert.ok(!signal.aborted)
  await agent({action:'stop',id:'film',attempt:(await job('film')).attempt})
  assert.ok(signal.aborted)
  pending.resolve(posterFile)
  await rejected
  assert.deepEqual(app.workspace.history.rows(),[])
  assert.equal(app.workspace.store.read('.space/attachments'),null)
})

test('asking the user while a poster is in flight pauses the edit until the action is retried',async t => {
  const pending = Promise.withResolvers<typeof posterFile>()
  let downloads = 0
  const {app,send,agent,job,call} = await local(t,{},async () => {downloads++; return pending.promise})
  await send('film')
  const download = () => call('downloadAttachment',args,'poster')
  const first = download()
  assert.equal(downloads,1)
  await assert.rejects(download(),/busy/)
  const question = call('ask',{question:'Keep this version?'})
  const {attempt,questionId,status} = await job('film')
  assert.equal(status,'waiting')
  pending.resolve(posterFile)
  await assert.rejects(first,/Waiting for input/)
  assert.equal(downloads,1)
  assert.deepEqual(app.workspace.history.rows(),[])
  await agent({action:'answer',id:'film',attempt,questionId:questionId!,text:'Yes'})
  await question
  const {change} = await download() as {change:Row}
  assert.deepEqual(app.workspace.store.read(change.paths[0]),png)
})
