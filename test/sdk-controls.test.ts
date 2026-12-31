import test from 'node:test'
import assert from 'node:assert/strict'
import { serializeCustom, serializeMetadata } from '../shared/views.ts'
import { windowTest } from './browser.ts'

function fixture(js: string) {
  const view = {name:'Sample', implementation:'sample', settings:{}}
  return {
    'Sample.view.md':serializeCustom(view),
    '.space/views/sample/view.md':serializeMetadata(view),
    '.space/views/sample/index.html':'<main></main><output></output>',
    '.space/views/sample/styles.css':'output { overflow-wrap: anywhere }',
    '.space/views/sample/view.js':js
  }
}

test('tabs, segments, search and filters work from the keyboard in a narrow view', async t => {
  const {page,file,service} = await windowTest(t,fixture(`
    const {ui} = Space
    let count = 0
    const change = value => document.querySelector('output').textContent = JSON.stringify([++count,value])
    document.querySelector('main').append(
      ui.tabs('Travel', ['Map', {label:'Timeline',value:'trips'}, 'Statistics'], 'Map', change),
      ui.segments('Currency', ['RUB','USD'], 'RUB', change),
      ui.search('Find a trip', 'Old', change),
      ui.filterBar({
        year:{label:'Year',options:['All','2025'],value:'2025'},
        type:{label:'Type',options:['Records','All','Very long option '.repeat(20)],initial:'All'}
      }, change))
  `))
  await file('Sample').click()
  await page.setViewportSize({width:320,height:680})
  const frame = page.frameLocator('iframe')
  const value = async () => JSON.parse(await frame.locator('output').innerText())
  const tabs = frame.getByRole('tablist',{name:'Travel'})
  const selected = tabs.getByRole('tab',{selected:true})
  assert.equal(await selected.innerText(),'Map')
  await selected.press('ArrowRight')
  assert.equal(await selected.innerText(),'Timeline')
  assert.ok(await selected.evaluate(control => document.activeElement === control))
  assert.deepEqual(await value(),[1,'trips'])
  await selected.press('End')
  await selected.press('ArrowRight')
  assert.deepEqual(await value(),[3,'Map'])
  const currency = frame.getByRole('group',{name:'Currency'})
  await currency.getByRole('button',{name:'USD'}).press('Space')
  assert.equal(await currency.getByRole('button',{pressed:true}).innerText(),'USD')
  assert.deepEqual(await value(),[4,'USD'])
  const search = frame.getByRole('searchbox',{name:'Find a trip'})
  assert.equal(await search.inputValue(),'Old')
  await search.fill('<input>')
  assert.deepEqual(await value(),[5,'<input>'])
  const type = frame.getByRole('combobox',{name:'Type'})
  await type.selectOption('Records')
  assert.deepEqual(await value(),[6,{year:'2025',type:'Records'}])
  await frame.getByRole('button',{name:'Reset filters'}).press('Enter')
  assert.deepEqual(await value(),[7,{year:'All',type:'All'}])
  assert.equal(await type.inputValue(),'All')
  assert.ok(await frame.locator('html').evaluate(node => node.scrollWidth === node.clientWidth))
  assert.deepEqual(service.workspace.history.rows(),[])
})

test('covers share local image reads, explain invalid links and recover when files change', async t => {
  const black = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  const red = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC'
  const path = 'Travel/Cover #1.png'
  const {page,file,service,put} = await windowTest(t,{
    ...fixture(`
      Space.csv.open('Travel/Trips.csv').then(({rows}) => {
        const main = document.querySelector('main')
        for (const row of rows)
          main.append(Space.ui.cover(() => Space.csv.link(row, 'cover'), row.title))
        main.append(Space.ui.cover('Travel/Cover #1.png', 'Another card'))
      })
    `),
    [path]:Buffer.from(black,'base64'),
    'Travel/Trips.csv':'title,cover\nParis,./Cover #1.png\nNew,./Coming.png\n<em>Text</em>,\nInvalid,../../Hidden.png'
  })
  const reads:string[] = []
  page.on('request', request => {
    if (!request.url().endsWith('/api')) return
    const {action,args} = request.postDataJSON()
    if (action === 'attachment' || action === 'csv') reads.push(args.path)
  })
  await file('Sample').click()
  const frame = page.frameLocator('iframe')
  const image = (name:string) => frame.getByRole('img',{name,exact:true})
  const data = (png:string) => 'data:image/png;base64,' + png
  assert.equal(await image('Paris').getAttribute('src'),data(black))
  assert.equal(await image('Another card').getAttribute('src'),data(black))
  await frame.getByText('Cover unavailable: Travel/Coming.png').waitFor()
  await frame.getByText(/invalid file link/).last().waitFor()
  await frame.getByText('<em>Text</em>',{exact:true}).waitFor()
  assert.deepEqual(reads.sort(),['Travel/Coming.png',path,'Travel/Trips.csv'])

  reads.length = 0
  put(path,Buffer.from(red,'base64'))
  put('Travel/Coming.png',Buffer.from(black,'base64'))
  service.workspace.poll()
  await image('New').waitFor()
  await t.waitFor(async () => {
    assert.equal(await image('Paris').getAttribute('src'),data(red))
    assert.equal(await image('Another card').getAttribute('src'),data(red))
  })
  assert.deepEqual(reads.sort(),['Travel/Coming.png',path])
  put(path,'Invalid image')
  service.workspace.poll()
  await frame.getByText('Cover unavailable: ' + path).first().waitFor()
  assert.equal(await image('Paris').count(),0)
  assert.equal(await image('New').getAttribute('src'),data(black))
})
