import test from 'node:test'
import assert from 'node:assert/strict'
import { unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { windowTest } from './browser.ts'

test('plain text keeps literal lines, copying and independent scroll without a draft',async t => {
  const raw = 'name,price\n"Билет",42\n<img src="https://example.invalid/x">\n<script>throw 1</script>'
  const line = 'start'+'x'.repeat(512*1024)+'end'
  const {page,file,tab,button,service,read} = await windowTest(t,{
    'Data.csv':raw, 'empty':'', 'long.txt':line, 'big.json':'[\n'+('  "sample",\n'.repeat(100000))+']'
  },{permissions:['clipboard-read','clipboard-write']})
  const text = page.getByRole('textbox',{name:'Plain text'})
  await file('Data.csv').click()
  await text.getByText('Билет',{exact:false}).waitFor()
  assert.equal(await text.getAttribute('aria-readonly'),'true')
  assert.equal(await text.getAttribute('contenteditable'),'false')
  assert.deepEqual(await text.locator('.cm-line').allTextContents(),raw.split('\n'))
  await page.locator('.cm-lineNumbers').getByText('4',{exact:true}).waitFor()
  assert.equal(await text.locator('img,script').count(),0)
  await text.press('Control+a')
  await text.press('Control+c')
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()),raw)
  await page.keyboard.type('replacement')
  await page.keyboard.press('Control+s')
  assert.deepEqual(await text.locator('.cm-line').allTextContents(),raw.split('\n'))
  await file('long.txt').click()
  await text.getByText(/^start/).waitFor()
  await text.press('Control+End')
  await text.getByText(/end$/).waitFor()
  await text.press('Control+a')
  await text.press('Control+c')
  assert.ok(await page.evaluate(() => navigator.clipboard.readText()) === line)
  await file('empty').click()
  await text.getByText('Empty file').waitFor()
  await file('big.json').click()
  await page.getByText(/Truncated preview/).waitFor()
  const scroller = page.locator('.file-text .cm-scroller')
  await scroller.evaluate(el => { el.scrollTop = 850 })
  await file('big.json').click({modifiers:['Control']})
  await tab('big.json').nth(1).waitFor()
  assert.equal(await scroller.evaluate(el => el.scrollTop),0)
  await tab('big.json').first().click()
  assert.ok(await scroller.evaluate(el => el.scrollTop > 800))
  await button('Back').click()
  await text.getByText('Empty file').waitFor()
  await button('Forward').click()
  assert.ok(await scroller.evaluate(el => el.scrollTop > 800))
  assert.equal(read('Data.csv'),raw)
  assert.equal(service.workspace.history.rows().length,0)
})

test('Back restores horizontal scroll when only the last line is wide',async t => {
  const {page,file,button} = await windowTest(t,{
    'Big.csv':'a\n'.repeat(10000)+'x'.repeat(5000), 'Other.txt':'Another document'
  })
  const scroller = page.locator('.file-text .cm-scroller')
  await file('Big.csv').click()
  await scroller.evaluate(el => { el.scrollTop = el.scrollHeight })
  await scroller.getByText(/^xxx/).waitFor()
  await scroller.evaluate(el => { el.scrollLeft = 4000 })
  const checkPosition = async () => {
    await scroller.getByText(/^xxx/).waitFor()
    await t.waitFor(async () => assert.equal(await scroller.evaluate(el => el.scrollLeft),4000))
  }
  await checkPosition()
  await file('Other.txt').click()
  await scroller.getByText('Another document').waitFor()
  await button('Back').click()
  await checkPosition()
})

test('a replaced or missing file clears stale content and unsupported files show details',async t => {
  const path = 'Route.json'
  const {root,put,page,file,service} = await windowTest(t,{[path]:'{"old":1}','Archive.zip':Buffer.from([1,0,2])})
  const release = Promise.withResolvers<void>()
  await page.route('**/api',async route => {
    if (route.request().postDataJSON().action !== 'preview') return route.fallback()
    await page.unroute('**/api')
    const response = await route.fetch()
    put(path,'{"new":2}')
    service.workspace.poll()
    await release.promise
    await route.fulfill({response})
  })
  await file(path).click()
  const text = page.getByRole('textbox',{name:'Plain text'})
  await text.getByText('{"new":2}').waitFor()
  const old = page.waitForResponse(response => response.url().endsWith('/api') &&
    response.request().postDataJSON().action === 'preview')
  release.resolve()
  await (await old).finished()
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.equal(await text.innerText(),'{"new":2}')
  put(path,'another revision')
  service.workspace.poll()
  await text.getByText('another revision').waitFor()
  unlinkSync(join(root,path))
  service.workspace.poll()
  await page.getByText('File unavailable.').waitFor()
  assert.equal(await text.count(),0)
  await file('Archive.zip').click()
  await page.getByRole('status').getByText('Archive.zip').waitFor()
  await page.getByText('ZIP file · 3 bytes').waitFor()
})

test('all supported images decode and large images fit a narrow tab or scroll at actual size',async t => {
  const {page,button,file,put,service} = await windowTest(t,{
    'bad.png':'invalid', 'dot.GIF':Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64'),
    'dot.bmp':Buffer.from('Qk1GAAAAAAAAADYAAAAoAAAAAgAAAAIAAAABABgAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==','base64'),
    'dot.avif':Buffer.from(
      'AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAAD5bWV0YQAAAAAAAAAvaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAFBpY3R1'+
      'cmVIYW5kbGVyAAAAAA5waXRtAAAAAAABAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAASEAAAAbAAAAKGlpbmYAAAAAAAEAAAAaaW5mZQIAAAAA'+
      'AQAAYXYwMUNvbG9yAAAAAGppcHJwAAAAS2lwY28AAAAUaXNwZQAAAAAAAAACAAAAAgAAABBwaXhpAAAAAAMICAgAAAAMYXYxQ4EADAAAAAAT'+
      'Y29scm5jbHgAAgACAAIAAAAAF2lwbWEAAAAAAAAAAQABBAECgwQAAAAjbWRhdAoJAAAAAAZ//MAgMg4QAMAAAAKAAAAAsBNLKA==','base64')
  })
  const formats = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1240
    canvas.height = 960
    return ['png','jpeg','webp'].map(format => canvas.toDataURL('image/'+format).split(',')[1])
  })
  const names = ['Map.PNG','Map.jpeg','Map.webp']
  names.forEach((name,i) => put(name,Buffer.from(formats[i],'base64')))
  service.workspace.poll()
  await file('bad.png').click()
  await page.getByRole('alert').filter({hasText:'Could not display this image.'}).waitFor()
  for (const name of ['dot.GIF','dot.bmp','dot.avif',...names]) {
    await file(name).click()
    const image = page.getByRole('img',{name})
    await image.evaluate(async el => (el as HTMLImageElement).decode())
  }
  await page.setViewportSize({width:390,height:700})
  const img = page.getByRole('img',{name:'Map.webp'})
  const pane = page.locator('.file-image')
  assert.ok(await img.evaluate(el => el.clientWidth <= innerWidth && el.clientHeight <= innerHeight))
  await button('Show full-size image').click()
  assert.equal(await img.evaluate(el => el.clientWidth),1240)
  await pane.evaluate(el => el.scrollTo(125,215))
  await button('Back').click()
  await page.getByRole('img',{name:'Map.jpeg'}).waitFor()
  await button('Forward').click()
  await button('Fit image to tab').waitFor()
  await t.waitFor(async () => assert.deepEqual(await pane.evaluate(el => [el.scrollLeft,el.scrollTop]),[125,215]))
  await button('Fit image to tab').press('Enter')
  await button('Show full-size image').waitFor()
  assert.equal(await pane.evaluate(el => el.scrollWidth),await pane.evaluate(el => el.clientWidth))
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
})
