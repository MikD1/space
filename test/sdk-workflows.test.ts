import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { windowTest } from './browser.ts'
import { serializeCustom, serializeMetadata } from '../shared/views.ts'

function view(js:string, html = '<main></main>', settings:Record<string,unknown> = {}) {
  const definition = {implementation:'collection',name:'Collection',settings}
  return {
    'Collection.view.md':serializeCustom(definition),
    '.space/views/collection/view.md':serializeMetadata(definition),
    '.space/views/collection/index.html':html,
    '.space/views/collection/styles.css':'',
    '.space/views/collection/view.js':js
  }
}

function expenses(source:string) {
  const recipe = (file:string) => readFileSync(new URL('../sdk/recipes/expenses/'+file,import.meta.url),'utf8')
  return view(recipe('view.js'),recipe('index.html'),{source})
}

test('the expenses recipe edits a sorted row in one change, follows undo and keeps a conflicting draft', async t => {
  const source = 'Data/Expenses.csv'
  const original = 'Category,Rating,Amount,Description\nFood,5,50,Soup\nTravel,4,10,Bus\nTravel,"3",20,Train\n'
  const {page,file,button,service,read,put} = await windowTest(t,{
    ...expenses(source),[source]:original
  })
  await file('Collection').click()
  const frame = page.frameLocator('iframe')
  const first = frame.locator('section button').first()
  const save = frame.getByRole('button',{name:'Save',exact:true})
  const description = frame.getByLabel('Description')
  const amount = frame.getByLabel('Amount')
  await first.click()
  assert.equal(await description.inputValue(),'Train')
  assert.ok(await save.isDisabled())
  await description.fill('Old proposal')
  await description.fill('Train, return')
  await amount.fill('35')
  await frame.locator('#save:enabled').waitFor()
  assert.equal(service.workspace.history.rows().length,0)
  await save.click()
  await frame.getByText('Train, return · 35').waitFor()
  assert.equal(read(source),original.replace('20,Train','35,"Train, return"'))
  assert.equal(service.workspace.history.rows().length,1)
  await button('Undo').click()
  await frame.getByText('Train · 20').waitFor()
  assert.equal(read(source),original)
  await first.click()
  await description.fill('Keep this draft')
  await amount.fill('99')
  put('Other.md','Unrelated')
  service.workspace.poll()
  await frame.locator('#save:enabled').waitFor()
  assert.equal(await description.inputValue(),'Keep this draft')
  const changed = original.replace('10,Bus','100,Coach')
  put(source,changed)
  service.workspace.poll()
  await frame.locator('dialog p:not(:empty)').waitFor()
  assert.match(await frame.locator('dialog p').innerText(),/changed|revision/i)
  assert.ok(await save.isDisabled())
  assert.equal(await description.inputValue(),'Keep this draft')
  assert.equal(await amount.inputValue(),'99')
  assert.equal(read(source),changed)
  await frame.getByRole('button',{name:'Cancel'}).click()
  await frame.getByText('Coach · 100').waitFor()
})

test('saving preserves multiline cells and keeps later input visible while waiting for the result', async t => {
  const source = 'Data/Expenses.csv'
  const original = 'Description,Amount,Category\r\n"Train\r\nreturn",20,Travel\r\n'
  const {page,file,read,service} = await windowTest(t,{...expenses(source),[source]:original})
  const frame = page.frameLocator('iframe')
  const release = Promise.withResolvers<void>()
  await page.route('**/api', async route => {
    if (route.request().postDataJSON().action === 'editCsv') {
      await release.promise
    }
    await route.fallback()
  })
  await file('Collection').click()
  await frame.locator('section button').click()
  assert.equal(await frame.getByLabel('Description').inputValue(),'Train\nreturn')
  assert.ok(await frame.locator('#save').isDisabled())
  const amount = frame.getByLabel('Amount')
  await amount.fill('35')
  const pending = page.waitForRequest(req => req.url().endsWith('/api') && req.postDataJSON().action === 'editCsv')
  try {
    await frame.locator('#save').click()
    await pending
    await amount.fill('40')
  } finally { release.resolve() }
  await frame.getByText(/Saved the earlier values/).waitFor()
  assert.equal(await amount.inputValue(),'40')
  assert.ok(await frame.locator('#save').isDisabled())
  assert.equal(read(source),original.replace(',20,',',35,'))
  assert.equal(service.workspace.history.rows().length,1)
})

test('moving an expense source in another window retires the old actions and keeps drafts available to copy', async t => {
  const source = 'Data/Expenses.csv', to = 'Data/Train.csv'
  const original = 'Description,Amount,Category\nTrain,20,Travel\n'
  const {page,file,read,button,service} = await windowTest(t,{...expenses(source),[source]:original})
  const frame = page.frameLocator('iframe')
  await file('Collection').click()
  await frame.locator('section button').click()
  const amount = frame.getByLabel('Amount')
  await amount.fill('999')
  await frame.locator('#save:enabled').waitFor()
  await service.execute('manual','move',{path:source,to,base:service.workspace.store.revision(source)},'rename')
  await page.getByText(/Copy your edits/).waitFor()
  await frame.locator('#save:disabled').waitFor()
  assert.equal(await amount.inputValue(),'999')
  assert.equal(read(to),original)
  await button('Reload view').click()
  await frame.getByText('Train · 20').click()
  assert.equal(await amount.inputValue(),'20')
  await amount.fill('35')
  await frame.locator('#save').click()
  await frame.getByText('Train · 35').waitFor()
  assert.equal(read(to),original.replace(',20,',',35,'))
  await frame.locator('dialog').waitFor({state:'hidden'})
  const prior = await page.locator('iframe').elementHandle()
  await service.execute('manual','move',{path:to,to:source,base:service.workspace.store.revision(to)},'restore')
  await page.waitForFunction(element => !element.isConnected,prior)
  await frame.getByText('Train · 35').click()
  await amount.fill('50')
  await frame.locator('#save').click()
  await frame.getByText('Train · 50').waitFor()
  assert.equal(read(source),original.replace(',20,',',50,'))
})

test('views re-read just the changed CSV, recover a missing table and follow folder membership', async t => {
  const table = 'Trips.csv', other = 'Places.csv'
  const {page,service,put,root,file} = await windowTest(t,{
    ...view(`
      const show = error => document.querySelector('main').textContent = error.message
      Space.watch({
        load: async data => {
          const [trips, places, notes, tasks] = await Promise.all([
            data.csv.open('Trips.csv'), data.csv.open('Places.csv').catch(() => null),
            data.notes.list({folder:'Health',text:true}), data.tasks.list({folder:'Health'})
          ])
          return [trips.rows[0].city, places?.rows[0].city ?? 'Missing',
            notes.items.map(item => item.text).sort().join(','), tasks.coverage.partial ? '?' : tasks.items.length]
        },
        render: values => document.querySelector('main').textContent = values.join('|'),
        error: show
      })`),
    [table]:'city\nParis','Health/Records/A.md':'First','Other.md':'Outside'
  })
  const reads:string[] = []
  page.on('request',req => {
    if (!req.url().endsWith('/api')) return
    const {action,args}=req.postDataJSON()
    if (action==='csv' || action==='read' && args.path.startsWith('Health/')) reads.push(args.path)
  })
  await file('Collection').click()
  const frame = page.frameLocator('iframe')
  const expect = (text:string) => frame.getByText(text,{exact:true}).waitFor()
  await expect('Paris|Missing|First|0')
  reads.length = 0
  put(other,'city\nLyon')
  put('Other.md','Outside change')
  service.workspace.poll()
  await expect('Paris|Lyon|First|0')
  assert.deepEqual(reads.splice(0),[other])
  put(table,'city\nNice')
  service.workspace.poll()
  await expect('Nice|Lyon|First|0')
  assert.deepEqual(reads.splice(0),[table])
  put('Health/B.md','- [ ] New')
  service.workspace.poll()
  await expect('Nice|Lyon|- [ ] New,First|1')
  assert.deepEqual(reads.splice(0),['Health/B.md'])
  put('Health/Records/A.md','Changed')
  service.workspace.poll()
  await expect('Nice|Lyon|- [ ] New,Changed|1')
  assert.deepEqual(reads.splice(0),['Health/Records/A.md'])
  rmSync(join(root,'Health/B.md'))
  service.workspace.poll()
  await expect('Nice|Lyon|Changed|0')
  assert.deepEqual(reads,[])
})
