import test from 'node:test'
import assert from 'node:assert/strict'
import { openChangeHistory, windowTest } from './browser.ts'
import { controller, helpers } from './control.ts'
import { writeTranscript } from '../shared/search.ts'
import type { Row } from '../shared/model.ts'

test('file previews share note navigation, follow moves and preserve inline images', async t => {
  const csv = 'Data/Trip expenses.csv'
  const note = 'Trip/Plan.md'
  const photo = '.space/attachments/2026-01/map.png'
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
  const original = '[Check costs][table]\n\n[table]: ../Data/Trip%20expenses.csv\n\n'+
    '![Route](../'+photo+') [See map](../'+photo+') [Missing](../missing.json)'
  const {page,button,file,tab,read,service} = await windowTest(t,{
    [csv]:'Item,Cost\nTrain,750', [note]:original, [photo]:png
  })
  const {workspace} = service
  await file('Trip').click()
  await file('Plan').click()
  const main = page.getByRole('main')
  await main.getByRole('img',{name:'Route'}).waitFor()
  assert.equal(await main.getByRole('link',{name:'Missing'}).count(),0)
  await main.getByTitle('Missing file: missing.json').waitFor()
  await main.getByRole('link',{name:'Check costs'}).press('Enter')
  await main.getByRole('cell',{name:'Train'}).waitFor()
  await main.getByRole('cell',{name:'750'}).waitFor()
  assert.equal(await file('Trip expenses.csv').getAttribute('aria-current'),'page')
  assert.equal(await button('Edit Markdown').count(),0)
  await button('Back').click()
  await main.getByRole('link',{name:'See map'}).click({modifiers:['Control']})
  await tab('map.png').waitFor()
  await main.locator('img').waitFor()
  assert.equal(await file('.space').count(),0)
  await tab('Plan').click()
  await button('Forward').click()
  await main.getByRole('cell',{name:'Train'}).waitFor()
  await main.getByRole('cell',{name:'750'}).waitFor()
  assert.equal(workspace.history.rows().length,0)
  const {change} = workspace.execute('move',{path:csv,to:'Travel.csv',base:workspace.store.revision(csv)},
    'move-csv',{window:'test'}) as {change:Row}
  await tab('Travel.csv').waitFor()
  assert.ok(read(note).includes('../Travel.csv'))
  await t.waitFor(() => assert.deepEqual(JSON.parse(read('.space/tabs.json')).targets,['file:Travel.csv','file:'+photo]))
  workspace.execute('undo',{id:change.id},'undo-csv',{window:'test'})
  await tab('Trip expenses.csv').waitFor()
  assert.equal(read(note),original)
  await page.reload()
  await main.getByRole('cell',{name:'Train'}).waitFor()
  await main.getByRole('cell',{name:'750'}).waitFor()
  assert.equal(await tab('Trip expenses.csv').getAttribute('aria-selected'),'true')
  await tab('map.png').click()
  await main.locator('img').waitFor()
  assert.deepEqual(workspace.store.read(photo),png)
})

test('literal filenames survive next to the start page, history and view targets',async t => {
  const paths = ['blank','history',':blank',':history',':view:tasks','view:tasks','file:blank']
  const {page,file,button,tab,read,service} = await windowTest(t,
    Object.fromEntries(paths.map(name => [name,'Source '+name])))
  await button('New tab').click()
  await button('New tab').click()
  await openChangeHistory(page)
  await tab('Change history').waitFor()
  for (const [i,name] of paths.entries()) {
    if (i===0) {
      await file(name).press('Shift+F10')
      await button('Open in new tab').click()
    } else await file(name).click({modifiers:['Control']})
    await page.getByText('Source '+name,{exact:true}).waitFor()
  }
  await t.waitFor(() => assert.deepEqual(JSON.parse(read('.space/tabs.json')).targets,
    ['blank','history',...paths.map(p=>'file:'+p)]))
  await page.reload()
  await tab('New tab').click()
  await button('New note').waitFor()
  await tab('Change history').click()
  assert.equal(await page.locator('.tree-item[aria-current]').count(),0)
  for(const name of paths) {
    await tab(name).click()
    await page.getByText('Source '+name,{exact:true}).waitFor()
    assert.equal(await file(name).getAttribute('aria-current'),'page')
  }
  await file('history').press('Enter')
  await page.getByText('Source history',{exact:true}).waitFor()
  await button('Back').click()
  await page.getByText('Source file:blank',{exact:true}).waitFor()
  assert.equal(service.workspace.history.rows().length,0)
})

test('Chat and window commands open a file without exposing its contents or enabling note actions',async t => {
  const control = controller()
  const path = 'Data/report.json'
  const secret = '{"private":"reading only"}'
  const transcript = writeTranscript({id:'c',title:'Report',messages:[
    {role:'assistant',id:'m',text:'See [the report](Data/report.json).'}
  ]})
  const {page,file,button,service} = await windowTest(t,{
    'Home.md':'Start here', [path]:secret, '.space/chats/c.md':transcript
  },{},control.driver)
  let window = ''
  page.on('request',req => { if(req.url().endsWith('/api')) window = req.postDataJSON().window })
  await file('Home').click()
  await button('Edit Markdown').waitFor()
  await helpers(service,()=>window).send('preview')
  const inspect = () => control.turn.call({action:'inspect',args:{}}) as Promise<{revision:number}>
  async function command(action:string,args:object={}) {
    const {revision} = await inspect()
    return control.turn.call({action:'command',args:{revision,action,args}}) as Promise<{error?:string}>
  }
  assert.equal((await command('conversation',{conversation:'c',message:'m'})).error,undefined)
  await page.getByRole('link',{name:'the report'}).click()
  await page.getByText(secret).waitFor()
  assert.equal(await button('Pin current note').count(),0)
  assert.ok(!JSON.stringify(await inspect()).includes('reading only'))
  assert.ok((await command('edit')).error)
  assert.ok((await command('open',{path,selection:[0,1]})).error)
  assert.ok((await command('history',{path})).error)
  assert.equal((await command('back')).error,undefined)
  await button('Edit Markdown').waitFor()
  assert.equal((await command('open',{path})).error,undefined)
  await page.getByText(secret).waitFor()
  assert.equal(service.workspace.history.rows().length,0)
})

test('renaming a preview to an unreadable document keeps the file tab usable through undo',async t => {
  const {page,service,file,tab,button} = await windowTest(t,{'Data.txt':'Plain content'})
  await file('Data.txt').click()
  await page.getByText('Plain content').waitFor()
  const {workspace} = service
  const {change} = workspace.execute('move',{path:'Data.txt',to:'Data.pdf',base:workspace.store.revision('Data.txt')},
    'move-text',{window:'test'}) as {change:Row}
  await tab('Data.pdf').waitFor()
  await page.getByRole('main').getByRole('alert').waitFor()
  assert.equal(await button('Open note').count(),0)
  workspace.execute('undo',{id:change.id},'undo-text',{window:'test'})
  await tab('Data.txt').waitFor()
  await page.getByText('Plain content').waitFor()
})
