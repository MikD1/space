import test from 'node:test'
import assert from 'node:assert/strict'
import { windowTest } from './browser.ts'
import { writeTranscript } from '../shared/search.ts'

test('Views has its own results and opens a keyboard selection without saving a file', async t => {
  const {page,button,tab,service} = await windowTest(t,{'Books/Reading List.md':'- [ ] Dune'},
    {viewport:{width:320,height:680}})
  await button('Search Space').click()
  const overlay = page.getByRole('dialog',{name:'Search Space'})
  const query = overlay.getByRole('combobox')
  const options = overlay.getByRole('option')
  for (const scope of ['All','Notes','Chats','Commands']) {
    await overlay.getByRole('button',{name:scope,exact:true}).click()
    assert.equal(await options.filter({hasText:/Open tasks|^Tasks$|Task overview|Bookshelf|Knowledge Graph|Open custom view/}).count(),0)
  }
  await button('Views').click()
  await options.nth(1).waitFor()
  assert.deepEqual((await options.allTextContents()).sort(),['Knowledge Graph','Tasks'])
  assert.ok(await overlay.evaluate(el => el.scrollWidth <= el.clientWidth))
  await query.fill('missing view')
  await overlay.getByText('No matching views').waitFor()
  await query.press('Enter')
  assert.ok(await overlay.isVisible())
  await query.fill('gRaPh')
  assert.equal(await options.textContent(),'Knowledge Graph')
  await query.press('Enter')
  await tab('Knowledge Graph').waitFor()
  const nav = page.getByRole('navigation')
  await nav.getByRole('button',{name:'Save view'}).waitFor()
  await page.frameLocator('iframe').locator('#legend .stats').waitFor()
  assert.ok(await nav.evaluate(el => el.scrollWidth <= el.clientWidth))
  const bar = (await nav.boundingBox())!
  const save = (await button('Save view').boundingBox())!
  assert.ok(save.x + save.width > bar.x + bar.width - 24)
  assert.equal(bar.y + bar.height,(await page.locator('iframe').boundingBox())!.y)
  await page.reload()
  await page.frameLocator('iframe').locator('#legend .stats').waitFor()
  assert.equal(service.workspace.history.rows().length,0)
})

test('keyboard commands, Cyrillic folding, highlighted source and separate message matches', async t => {
  const {page,button,service,file} = await windowTest(t,{
    'Guide.md':'# Guide\n\nНаш ёжик едет в Kyoto.',
    'Kyoto.md':'Trip notes',
    '.space/Hidden.md':'Kyoto',
    '.space/chats/journey.md':writeTranscript({id:'journey',title:'Japan',messages:[
      {role:'assistant',id:'train',text:'Book the Kyoto train'},
      {role:'user',id:'other',text:'Do not forget the pass'}
    ]})
  })
  const requests:string[] = []
  page.on('request', request => {
    if (request.url().endsWith('/api')) requests.push(request.postDataJSON().action)
  })
  await file('Guide').waitFor()
  await page.keyboard.press('Control+k')
  const query = page.getByRole('combobox',{name:'Search Space'})
  const result = page.getByRole('option')
  await query.fill('ky')
  await result.filter({hasText:'Japan'}).waitFor()
  const notes = page.getByRole('group',{name:'Notes'})
  assert.match(await notes.getByRole('option').first().innerText(),/^Kyoto/)
  assert.equal(await notes.getByRole('option').count(),2)
  await button('Chats').click()
  await result.filter({hasText:'Japan'}).waitFor()
  assert.equal(await notes.count(),0)
  await button('Notes').click()
  await query.fill('ежик')
  await notes.locator('mark').waitFor()
  assert.equal(await notes.locator('mark').textContent(),'ёжик')
  await query.press('ArrowDown')
  await query.press('Enter')
  await page.getByText('Наш ёжик едет в Kyoto.').waitFor()
  await page.waitForFunction(() => window.getSelection()?.toString() === 'ёжик')
  await button('Search Space').click()
  await query.fill('.space')
  await result.filter({hasText:'Show .space folder'}).click()
  await file('.space').waitFor()
  await page.keyboard.press('Control+k')
  await query.fill('history')
  await query.press('ArrowDown')
  await query.press('Enter')
  await page.getByRole('heading',{name:'Change history'}).waitFor()
  assert.equal(requests.filter(a => a === 'command').length,2)
  assert.ok(requests.every(a => ['snapshot','search','stat','read','inspect','command','saveTabs'].includes(a)))
  assert.equal(service.workspace.history.rows().length,0)
})

test('superseded searches cannot overwrite newer results and open results follow disk changes', async t => {
  const {page,file,put,button,service} = await windowTest(t,{'A.md':'apple','B.md':'blue'})
  await file('A').waitFor()
  let release!: () => void
  const paused = new Promise<void>(resolve => release = resolve)
  let observed!: () => void
  const sent = new Promise<void>(resolve => observed = resolve)
  await page.route('**/api', async route => {
    const {action,args} = route.request().postDataJSON()
    if (action !== 'search' || args.query !== 'apple') return route.fallback()
    const response = await route.fetch()
    observed()
    await paused
    await route.fulfill({response})
  })
  await button('Search Space').click()
  const input = page.getByRole('combobox',{name:'Search Space'})
  await input.fill('apple')
  await Promise.race([sent, page.waitForTimeout(3000).then(() => { throw Error('First query never arrived') })])
  await input.fill('blue')
  const notes = page.getByRole('group',{name:'Notes'})
  await notes.locator('mark').waitFor()
  release()
  put('A.md','blue too')
  service.workspace.poll()
  await notes.locator('mark').nth(1).waitFor()
  assert.deepEqual(await notes.locator('mark').allTextContents(),['blue','blue'])
  await input.press('Escape')
  await input.waitFor({state:'detached'})
})

test('reload during scan and live progress converge on a late hit, reporting unreadable files', {timeout:30000}, async t => {
  const sources:Record<string,string|Buffer> = {}
  for (let i=0;i<1600;i++) sources['Corpus/Note'+String(i).padStart(4,'0')+'.md'] =
    '# Chapter '+i+'\n\n' + ('## Heading\n\n- [ ] Buy tools 📅 2026-01-02\n\n[[Guide]]\n\n').repeat(6)
  sources['Corpus/ZZZ.md'] = 'Final search witness'
  sources['Skipped.md'] = Buffer.from([255,0,254])
  const {page,button,put,service} = await windowTest(t,sources)
  const find = async () => {
    await button('Search Space').click()
    await page.getByRole('combobox',{name:'Search Space'}).fill('witness')
  }
  await find()
  await page.getByText(/Indexing/).first().waitFor()
  await page.reload()
  await find()
  await page.getByRole('option').filter({hasText:'ZZZ'}).waitFor({timeout:18000})
  const coverage = page.locator('.index-coverage')
  await coverage.locator('summary').click()
  await coverage.getByText('Skipped.md').waitFor()
  // Repair the file when Retry leaves the browser. An earlier write lets
  // the file watcher finish the repair and remove the button mid-click.
  await page.route('**/api',route => {
    if (route.request().postDataJSON().action === 'retryIndex') put('Skipped.md','One more witness')
    return route.fallback()
  })
  const [response] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api') && r.request().postDataJSON().action === 'retryIndex'),
    coverage.getByRole('button',{name:'Retry'}).click()
  ])
  assert.ok(response.ok())
  await page.getByRole('option').filter({hasText:'witness'}).nth(1).waitFor({timeout:18000})
  await coverage.waitFor({state:'detached'})
  const result = await service.index.execute('search',{query:'witness'})
  assert.deepEqual(result.coverage.skipped,[])
  assert.equal(result.items.length,2)
})

test('searching hidden Markdown highlights source without publishing the draft query', async t => {
  const {page,button,file,service} = await windowTest(t,{
    'Calendar.md':'Paragraph\n\n'.repeat(100)+'- [ ] Plan trip 📅 2028-07-26'
  })
  let windowId = ''
  page.on('request', request => {
    if (request.url().endsWith('/api')) windowId = request.postDataJSON().window
  })
  await file('Calendar').waitFor()
  await button('Search Space').click()
  await page.getByRole('combobox').fill('2028-07-26')
  const hit = page.getByRole('option').filter({hasText:'Calendar'})
  await hit.waitFor()
  const state = await service.execute(windowId,'inspect',{},undefined,'other-job')
  assert.doesNotMatch(JSON.stringify(state), /2028-07-26/)
  await hit.click()
  await button('Read note').waitFor()
  await page.waitForFunction(() => window.getSelection()?.toString() === '2028-07-26')
  assert.ok(await page.locator('.cm-scroller').evaluate(el => el.scrollTop > 0))
  await button('Read note').click()
  await button('Edit Markdown').waitFor()
})

test('live results return to page one when the previous page no longer exists', async t => {
  const {page,button,put,service} = await windowTest(t,{
    'Long.md':Array.from({length:42},(_,i) => 'uniqueTerm line ' + i).join('\n')
  })
  await button('Search Space').click()
  await page.getByRole('combobox').fill('uniqueTerm')
  await button('Next').click()
  await page.getByRole('option').filter({hasText:'line 41'}).waitFor()
  put('Long.md','uniqueTerm remaining')
  service.workspace.poll()
  await page.getByRole('option').filter({hasText:'remaining'}).waitFor()
  assert.equal(await page.getByText('No local matches').count(),0)
})
