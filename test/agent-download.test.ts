import assert from 'node:assert/strict'
import test from 'node:test'
import type { Row } from '../shared/model.ts'
import { windowTest } from './browser.ts'
import { helpers, local } from './control.ts'
import { fixture } from './fixture.ts'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
const args = {url:'https://images.example.invalid/art?id=123',name:'Dune-2021'}

test('Chat downloads a poster once and a nested film note displays the local copy after reload',async t => {
  const folder = '.space/attachments/2026-12/'
  const original = folder+'Dune-2021.png'
  const path = folder+'Dune-2021 2.png'
  const note = 'Films/Dune.md'
  const text = '# Dune\n\n![Poster](../'+folder+'Dune-2021%202.png)\n\n[Source](https://example.invalid/film)'
  const driver = fixture([
    {action:'actions',args:{names:['downloadImage']},expect:'"requiresOperationId":true'},
    {action:'downloadImage',args,op:'poster',requested:true,expect:path},
    {action:'save',args:{path:note,base:'absent',text},op:'film',requested:true,expect:note},
    {delta:'Poster saved.'}
  ])
  const requests:string[] = []
  const {service,page,button,file,read} = await windowTest(t,{[original]:'existing','Films/Watchlist.md':'# Watchlist'},
    {timezoneId:'America/Los_Angeles'},driver,async url => {requests.push(url); return png})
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
  assert.deepEqual(rows.map(row => row.action),['upload','save'])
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

test('poster retries reuse the recorded upload even after undo and never refetch its URL',async t => {
  let downloads = 0
  const {app,agent,send,job,call} = await local(t,{},async () => {downloads++; return png})
  await send('film')
  await assert.rejects(app.execute('local','downloadImage',args,'poster'),/Unknown action/)
  await assert.rejects(call('downloadImage',args),/stable op/)
  await assert.rejects(call('downloadImage',{...args,name:'../escape'},'poster'))
  assert.equal(downloads,0)
  const poster = async (op:string) => (await call('downloadImage',args,op) as {change:Row}).change
  const {id,paths:[path]} = await poster('poster')
  assert.equal((await poster('poster')).id,id)
  for (const changed of [{...args,url:args.url+'4'},{...args,name:'Other'}])
    await assert.rejects(call('downloadImage',changed,'poster'),/Operation ID reused/)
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
  const pending = Promise.withResolvers<Buffer>()
  const {app,send,agent,job,call} = await local(t,{},async (url,signal) => {
    if (url.endsWith('denied')) throw Error('Image download blocked.')
    if (url.endsWith('html')) return Buffer.from('<html>Image not available</html>')
    started.resolve(signal)
    return pending.promise
  })
  await send('film')
  for (const suffix of ['denied','html'])
    await assert.rejects(call('downloadImage',{...args,url:args.url+suffix},suffix))
  const rejected = assert.rejects(call('downloadImage',args,'poster'))
  const signal = await started.promise
  assert.ok(!signal.aborted)
  await agent({action:'stop',id:'film',attempt:(await job('film')).attempt})
  assert.ok(signal.aborted)
  pending.resolve(png)
  await rejected
  assert.deepEqual(app.workspace.history.rows(),[])
  assert.equal(app.workspace.store.read('.space/attachments'),null)
})

test('asking the user while a poster is in flight pauses the edit until the action is retried',async t => {
  const pending = Promise.withResolvers<Buffer>()
  let downloads = 0
  const {app,send,agent,job,call} = await local(t,{},async () => {downloads++; return pending.promise})
  await send('film')
  const download = () => call('downloadImage',args,'poster')
  const first = download()
  assert.equal(downloads,1)
  await assert.rejects(download(),/busy/)
  const question = call('ask',{question:'Keep this version?'})
  const {attempt,questionId,status} = await job('film')
  assert.equal(status,'waiting')
  pending.resolve(png)
  await assert.rejects(first,/Waiting for input/)
  assert.equal(downloads,1)
  assert.deepEqual(app.workspace.history.rows(),[])
  await agent({action:'answer',id:'film',attempt,questionId:questionId!,text:'Yes'})
  await question
  const {change} = await download() as {change:Row}
  assert.deepEqual(app.workspace.store.read(change.paths[0]),png)
})
