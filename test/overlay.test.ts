import test from 'node:test'
import assert from 'node:assert/strict'
import { windowTest } from './browser.ts'
import { writeTranscript } from '../shared/search.ts'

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
  assert.ok(requests.every(a => ['snapshot','search','read','inspect','command','saveTabs'].includes(a)))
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
  await Promise.race([sent, page.waitForTimeout(3000)])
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
  put('Skipped.md','One more witness')
  await page.getByRole('button',{name:/Retry/}).first().click()
  await page.getByRole('option').filter({hasText:'witness'}).nth(1).waitFor({timeout:18000})
  const result = await service.index.execute('search',{query:'witness'})
  assert.deepEqual(result.coverage.skipped,[])
  assert.equal(result.items.length,2)
})
