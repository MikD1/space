import test from 'node:test'
import assert from 'node:assert/strict'
import { windowTest } from './browser.ts'

test('All and CSV show matching records and open the first matching cell without editing or quoting it',async t => {
  const columns = Array.from({length:24},(_,i) => 'Field '+i)
  const rows = Array.from({length:400},() => columns.map(() => ''))
  rows[380].splice(20,3,'2026-03-20','Kyoto','Kyoto again')
  const source = [columns,...rows].map(row => row.join(',')).join('\n')
  const {page,button,file,tab,read} = await windowTest(t,{
    'Travel/Trips.csv':source,'Places.csv':'Name\nKyoto','Plan.md':'Visit Kyoto',
    'Broken.csv':'Name,Date\nKyoto',
    '.space/settings.json':JSON.stringify({codex:{overlay:{model:'former',effort:'low'}}})
  },{},{
    async connect() { return [{model:'current',displayName:'Current',isDefault:true,defaultEffort:'low',efforts:['low']}] },
    async run() { assert.fail('Navigation must not start a model request') }
  })
  await file('Plan').click()
  await button('Chat').click()
  await button('Connect Codex').click()
  const chat = page.getByLabel('Message Codex')
  await chat.fill('Keep this draft')
  await button('Search Space').click()
  const dialog = page.getByRole('dialog',{name:'Search Space'})
  const input = dialog.getByRole('combobox')
  const records = dialog.getByRole('group',{name:'CSV'}).getByRole('option')
  await input.fill('kyoto')
  await dialog.getByRole('group',{name:'Notes'}).waitFor()
  await records.nth(1).waitFor()
  // An unavailable model leaves a recoverable Ask Codex draft.
  await input.press('Enter')
  await dialog.getByRole('alert').filter({hasText:/unavailable/i}).waitFor()
  await button('CSV').click()
  await records.nth(1).waitFor()
  assert.equal(await dialog.getByRole('group',{name:'Notes'}).count(),0)
  assert.deepEqual(await records.locator('mark').allTextContents(),['Kyoto','Kyoto'])
  assert.match(await records.first().innerText(),/Places.csv\s*Row 1/)
  assert.match(await records.nth(1).innerText(),/Trips.csv\s*Row 381 · Travel\s*2026-03-20/)
  await dialog.locator('.index-coverage summary').click()
  await dialog.getByText('Broken.csv').waitFor()
  await records.nth(1).click({modifiers:['Control']})
  const match = page.locator('td[aria-current]')
  await match.waitFor()
  assert.equal(await match.innerText(),'Kyoto')
  assert.deepEqual(await match.evaluate(cell => {
    const grid = cell.closest('.csv-grid')!.getBoundingClientRect()
    const box = cell.getBoundingClientRect()
    return [cell.dataset.r,cell.dataset.c,box.left >= grid.left+46 && box.right <= grid.right,
      box.top >= grid.top+40 && box.bottom <= grid.bottom]
  }),['381','21',true,true])
  assert.equal(await page.locator('td textarea').count(),0)
  assert.equal(await tab('Plan').count(),1)
  assert.equal(await chat.inputValue(),'Keep this draft')
  assert.equal(read('Travel/Trips.csv'),source)
  await button('Search Space').click()
  assert.equal(await input.inputValue(),'kyoto')
  assert.equal(await page.locator('.quotation').count(),0)
})

test('a stale record refreshes the query, waits for another choice and loses its highlight on replacement',async t => {
  const path = 'Trips.csv'
  const {page,button,put,service} = await windowTest(t,{[path]:'City\nKyoto'})
  await button('Search Space').click()
  const input = page.getByRole('combobox')
  await input.fill('Kyoto')
  const option = page.getByRole('option').filter({hasText:path})
  await option.getByText('Row 1').waitFor()
  // Change the file as the browser verifies the result, before the watcher can refresh the list.
  let replace = true
  await page.route('**/api',route => {
    if (replace && route.request().postDataJSON().action === 'preview') {
      replace = false
      put(path,'City\nOsaka\nKyoto')
      service.workspace.poll()
    }
    return route.fallback()
  })
  await option.click()
  await page.getByText(/Choose a result again/).waitFor()
  assert.equal(await page.locator('td[aria-current]').count(),0)
  await option.getByText('Row 2').waitFor()
  await input.press('ArrowDown')
  await input.press('Enter')
  const match = page.locator('td[aria-current]')
  assert.equal(await match.getAttribute('data-r'),'2')
  put(path,'City\nOsaka\nSapporo')
  service.workspace.poll()
  await page.getByRole('cell',{name:'Sapporo'}).waitFor()
  assert.equal(await match.count(),0)
  assert.equal(await page.locator('td:focus').count(),0)
})

test('opening a CSV result keeps conflicting edits intact',async t => {
  const path = 'Trips.csv'
  const {page,file,button,put,read,service} = await windowTest(t,{[path]:'City\nKyoto'})
  await file(path).click()
  await page.getByRole('cell',{name:'Kyoto'}).click()
  await page.locator('td textarea').fill('My trip')
  put(path,'City\nOsaka')
  service.workspace.poll()
  await button('Compare').waitFor()
  await button('Search Space').click()
  await page.getByRole('combobox').fill('Osaka')
  await page.getByRole('option').filter({hasText:path}).click()
  await page.getByText(/Finish editing Trips.csv/).waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('cell',{name:'My trip'}).waitFor()
  assert.equal(await page.locator('td[aria-current]').count(),0)
  assert.equal(read(path),'City\nOsaka')
})

test('only modified clicks follow literal CSV paths and keep the original tab and scroll position',async t => {
  const path = 'Travel/Trips.csv'
  const text = 'Link\n'+'stop\n'.repeat(200)+
    './Plan #1.md\n../.space/attachments/Cover #1.txt\n./Missing.md\n../.space/settings.json\nPlan #1.md'
  const {page,file,tab,read} = await windowTest(t,{
    [path]:text,'Travel/Plan #1.md':'My itinerary','.space/attachments/Cover #1.txt':'Cover caption'
  })
  await file('Travel').click()
  await file('Trips.csv').click()
  const grid = page.locator('.csv-grid')
  await grid.evaluate(el => el.scrollTo(0,el.scrollHeight))
  const cell = (name:string) => page.getByRole('cell',{name,exact:true})
  const note = cell('./Plan #1.md')
  await note.click()
  await page.getByRole('textbox',{name:'Edit Link in row 201'}).press('Escape')
  const position = await grid.evaluate(el => el.scrollTop)
  await note.click({modifiers:['Control']})
  await page.getByText('My itinerary').waitFor()
  await tab('Trips.csv').click()
  await note.waitFor()
  assert.equal(await grid.evaluate(el => el.scrollTop),position)
  await cell('../.space/attachments/Cover #1.txt').click({modifiers:['Meta']})
  await page.getByRole('textbox',{name:'Plain text'}).getByText('Cover caption').waitFor()
  await tab('Trips.csv').click()
  for (const value of ['./Missing.md','../.space/settings.json']) {
    await cell(value).click({modifiers:['Control']})
    await page.getByRole('alert').filter({hasText:value}).waitFor()
  }
  await cell('Plan #1.md').click({modifiers:['Control']})
  await page.getByRole('textbox',{name:'Edit Link in row 205'}).waitFor()
  assert.equal(await page.getByRole('tab').count(),3)
  assert.equal(read(path),text)
})

test('rename counts and deletion warnings include referring tables',async t => {
  const {page,file,button} = await windowTest(t,{
    'Pictures/cover.png':'image','Travel/Trips.csv':'Cover\n../Pictures/cover.png\n../Pictures/cover.png'
  })
  await file('Pictures').press('F2')
  await page.getByText('1 file needs link updates').waitFor()
  await button('Cancel').click()
  await file('Pictures').click()
  await file('cover.png').click({button:'right'})
  await button('Delete attachment').click()
  const warning = page.getByRole('dialog',{name:'Confirm deletion'})
  await warning.getByText('Travel/Trips.csv').waitFor()
  await warning.getByRole('button',{name:'Cancel'}).click()
})
