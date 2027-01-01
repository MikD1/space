import assert from 'node:assert/strict'
import { unlinkSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import type { Page } from 'playwright'
import { viewOperation } from '../shared/bridge.ts'
import type { Row } from '../shared/model.ts'
import { writeTranscript } from '../shared/search.ts'
import { windowTest } from './browser.ts'
import { controller, helpers } from './control.ts'

const path = 'Report.pdf'
const chat = '.space/chats/c.md'
const transcript = writeTranscript({id:'c',title:'Trip',messages:[
  {role:'assistant',id:'m',text:'[Report](Report.pdf) [Station](Report.pdf#page=5)'}
]})
const scan = '<img width="400" height="180" src="data:image/png;base64,'+
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAH0lEQVR4AdzKMQ0AAADCsAX/nsEB/CzZVxncFqMPEAAAAP//wlBBlQAAAAZJREFUAwBzuRABOKKDRAAAAABJRU5ErkJggg==">'

async function report(app:Awaited<ReturnType<typeof windowTest>>,count=6) {
  const printer = await app.browser.newPage()
  const pages = ['<h1>Маршрут</h1>',scan,scan+'<h1>План</h1><a href="https://example.invalid/">External</a>']
  while (pages.length < count) pages.push('Sheet '+(pages.length+1))
  await printer.setContent('<style>section{break-before:page}</style>'+
    pages.map(content => '<section>'+content+'</section>').join(''))
  const pdf = await printer.pdf()
  await printer.close()
  app.put(path,pdf)
  app.service.workspace.poll()
  return pdf
}

async function current(page:Page,n:number) {
  // PDF.js can draw neighboring pages. Verify the canvas is actually in view.
  const sheet = page.locator('.pdfViewer .page[data-page-number="'+n+'"]')
  await sheet.locator('canvas').waitFor()
  await page.waitForFunction(number => {
    const pane = document.querySelector('.pdf-scroll')?.getBoundingClientRect()
    const canvas = document.querySelector('[data-page-number="'+number+'"] canvas')?.getBoundingClientRect()
    return pane && canvas && canvas.top < pane.bottom && canvas.bottom > pane.top &&
      document.querySelector<HTMLInputElement>('[aria-label="Page number"]')?.value === String(number)
  },n)
  return sheet
}

test('Files opens a long PDF locally, draws scans on demand and lets readers copy Cyrillic text',async t => {
  const app = await windowTest(t,{},{permissions:['clipboard-read','clipboard-write']})
  const {page,button,file,service} = app
  const pdf = await report(app,48)
  const history = service.workspace.history.rows()
  const workers = () => page.workers().filter(w => w.url().includes('pdf.worker'))
  assert.equal(workers().length,0)
  await file(path).click()
  const first = await current(page,1)
  assert.equal(workers().length,1)
  assert.equal(new URL(workers()[0].url()).origin,service.url)
  assert.equal(await button('Edit Markdown').count(),0)
  const reader = page.locator('.pdf-reader')
  await reader.getByText('of 48',{exact:true}).waitFor()
  await first.getByText('Маршрут').dblclick()
  await page.keyboard.press('Control+c')
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()),'Маршрут')
  const input = page.getByLabel('Page number')
  await input.fill('49')
  await input.press('Enter')
  await reader.getByRole('alert').filter({hasText:'Page 49 is outside this PDF'}).waitFor()
  await current(page,1)
  for (const n of [2,3]) {
    await input.fill(String(n))
    await input.press('Enter')
    const sheet = await current(page,n)
    await t.waitFor(async () => {
      const [red,green] = await sheet.locator('canvas').evaluate((el:HTMLCanvasElement) =>
        [...el.getContext('2d')!.getImageData(el.width/6,el.height/10,1,1).data])
      assert.ok(red>200 && green<50)
    })
    if (n===2) assert.equal(await sheet.locator('.textLayer span').count(),0)
    else await sheet.getByText('План').waitFor()
  }
  assert.equal(await reader.getByRole('alert').count(),0)
  assert.equal(await reader.locator('a,form,iframe').count(),0)
  assert.equal(await reader.locator('[data-page-number="48"] canvas').count(),0)
  const scroll = page.locator('.pdf-scroll')
  await scroll.evaluate(el => { el.scrollTop = el.scrollHeight })
  await (await current(page,48)).getByText('Sheet 48').waitFor()
  assert.ok(await reader.locator('canvas').count()<12)
  await page.setViewportSize({width:390,height:700})
  const fits = () => t.waitFor(async () => assert.ok(await scroll.evaluate(el =>
    el.scrollWidth===el.clientWidth && document.documentElement.scrollWidth<=innerWidth)))
  await fits()
  await button('Zoom in').click()
  await button('Zoom in').click()
  assert.ok(await scroll.evaluate(el => el.scrollWidth>el.clientWidth))
  await button('Zoom out').click()
  await button('Fit to width').click()
  await fits()
  await button('New tab').click()
  await t.waitFor(() => assert.equal(workers().length,0))
  assert.equal(await reader.count(),0)
  assert.deepEqual(service.workspace.store.read(path),pdf)
  assert.deepEqual(service.workspace.history.rows(),history)
})

test('nested PDF links keep separate positions across tabs and navigation and follow moves and undo',async t => {
  const note = 'Trip/Plan.md'
  const original = '[Full report](../Report.pdf) [Station](../Report.pdf#page=5)'
  const app = await windowTest(t,{[note]:original,[chat]:transcript})
  const {button,file,page,tab,read,service:{workspace}} = app
  await report(app)
  const history = workspace.history.rows()
  await file('Trip').click()
  await file('Plan').click()
  await page.getByRole('link',{name:'Full report'}).click()
  await current(page,1)
  await button('Back').click()
  await page.getByRole('link',{name:'Station'}).click()
  await (await current(page,5)).getByText('Sheet 5').waitFor()
  await button('Zoom in').click()
  const scroll = page.locator('.pdf-scroll')
  await scroll.evaluate(el => el.scrollBy(64,120))
  const position = () => scroll.evaluate(el => [el.scrollLeft,el.scrollTop,el.scrollWidth])
  const saved = await position()
  assert.ok(saved[0]>0 && saved[1]>120)
  const restored = async () => {
    await current(page,5)
    await t.waitFor(async () => assert.deepEqual(await position(),saved))
  }
  await file('Plan').click({modifiers:['Control']})
  await tab(path).click()
  await restored()
  await button('Back').click()
  await page.getByRole('link',{name:'Station'}).waitFor()
  await button('Forward').click()
  await restored()
  assert.deepEqual(workspace.history.rows(),history)
  const {change} = workspace.execute('move',{path,to:'Map.pdf',base:workspace.store.revision(path)},
    'move-pdf',{window:'test'}) as {change:Row}
  await tab('Map.pdf').waitFor()
  await current(page,5)
  assert.equal(read(note),original.replaceAll('Report.pdf','Map.pdf'))
  assert.equal(read(chat),transcript.replaceAll('Report.pdf','Map.pdf'))
  workspace.execute('undo',{id:change.id},'undo-pdf',{window:'test'})
  await tab(path).waitFor()
  await current(page,5)
  assert.equal(read(note),original)
  assert.equal(read(chat),transcript)
  await page.reload()
  await current(page,1)
})

// Minimal ASCII documents for cases the browser's print API cannot produce.
function fixture(pages:string[], extras:string[]=[], trailer='') {
  const kids = pages.map((_,i) => (i+3)+' 0 R').join(' ')
  const objects = [
    '<</Type /Catalog /Pages 2 0 R>>',
    '<</Type /Pages /Kids ['+kids+'] /Count '+pages.length+' /MediaBox [0 0 612 792]>>',
    ...pages.map(page => '<</Type /Page /Parent 2 0 R '+page+'>>'),
    ...extras
  ]
  let source = '%PDF-1.6\n'
  const entries = objects.map((body,i) => {
    const offset = source.length
    source += (i+1)+' 0 obj\n'+body+'\nendobj\n'
    return String(offset).padStart(10,'0')+' 00000 n\r\n'
  })
  return source+'xref\n0 '+(objects.length+1)+'\n0000000000 65535 f\r\n'+entries.join('')+
    'trailer\n<</Size '+(objects.length+1)+' /Root 1 0 R '+trailer+'>>\nstartxref\n'+source.length+'\n%%EOF'
}

const locked = fixture([''],[
  '<</Filter /Standard /V 1 /R 2 /P -4 /O (00000000000000000000000000000000) /U (00000000000000000000000000000000)>>'
],'/Encrypt 4 0 R /ID [(fixture)(fixture)]')

function brokenScan(properties:string, image='Pic') {
  const command = 'q 200 0 0 200 0 0 cm /'+image+' Do Q'
  return fixture(['/Contents 5 0 R /Resources <</XObject <</Pic 4 0 R>>>>'],[
    '<</Type /XObject /Subtype /Image /ColorSpace /DeviceRGB /BitsPerComponent 8 '+
      properties+' /Length 1>>\nstream\nA\nendstream',
    '<</Length '+command.length+'>>\nstream\n'+command+'\nendstream'
  ])
}

test('a taller previous page cannot displace a PDF citation in a narrow tab',async t => {
  const {file,page,button} = await windowTest(t,{
    'Plan.md':'[Last page](Mixed.pdf#page=5)',
    'Mixed.pdf':fixture(['','','','/MediaBox [0 0 1500 2000]',''])
  })
  await file('Plan').click()
  await page.setViewportSize({width:390,height:700})
  await page.getByRole('link',{name:'Last page'}).click()
  // Wait for the adjacent page to acquire its own size if it shares the viewport.
  await page.waitForFunction(() => {
    const pane = document.querySelector('.pdf-scroll')?.getBoundingClientRect()
    const previous = document.querySelector('[data-page-number="4"]')?.getBoundingClientRect()
    return pane && previous && (previous.bottom <= pane.top || previous.height > pane.height)
  })
  await current(page,5)
  const input = page.getByLabel('Page number')
  for (const n of [1,5]) {
    await input.fill(String(n))
    await input.press('Enter')
    await current(page,n)
  }
  await button('Back').click()
  await button('Forward').click()
  await current(page,5)
})

test('PDF limits prevent partial rendering of oversized scans and excessively long documents',async t => {
  const {page,file} = await windowTest(t,{
    'Scan.pdf':brokenScan('/Width 6000 /Height 6000'), 'Long.pdf':fixture(Array(10_001).fill('')),
    'Plan.md':'[Last page](Tall.pdf#page=180)',
    'Tall.pdf':fixture(Array(180).fill('/MediaBox [0 0 72 14400]'))
  },{viewport:{width:1800,height:800}})
  const alert = page.getByRole('main').getByRole('alert')
  await file('Long.pdf').click()
  await alert.filter({hasText:'10,000-page limit'}).waitFor()
  await file('Scan.pdf').click()
  await alert.filter({hasText:'33,554,432 pixels'}).waitFor()
  await file('Plan').click()
  await page.getByRole('link',{name:'Last page'}).click()
  await alert.filter({hasText:/too tall|scroll limit/}).waitFor()
  assert.equal(await page.locator('.pdf-reader canvas').count(),0)
})

test('a damaged or absent scan shows an error instead of a blank page',async t => {
  const {page,file} = await windowTest(t,{
    'Bad.pdf':brokenScan('/Width 200 /Height 200 /Filter /DCTDecode'),
    'Missing.pdf':brokenScan('/Width 200 /Height 200','Missing')
  })
  for (const name of ['Bad.pdf','Missing.pdf']) {
    await file(name).click()
    await page.getByRole('main').getByRole('alert').filter({hasText:/Could not (display page|open this PDF)/}).waitFor()
    assert.equal(await page.locator('.pdf-reader canvas').count(),0)
  }
})

test('invalid citations and unavailable PDFs show errors and cannot leave stale pages behind',async t => {
  const app = await windowTest(t,{
    'Note.md':'[Invalid](Report.pdf#page=0) [Outside](Report.pdf#page=8) [Missing](Gone.pdf#page=3)',
    'Damaged.pdf':'%PDF-1.6\ntruncated', 'Locked.pdf':locked
  })
  const {page,file,button,root,service} = app
  await report(app)
  const alert = page.getByRole('main').getByRole('alert')
  await file('Note').click()
  await page.getByTitle('Missing file: Gone.pdf#page=3').waitFor()
  await page.getByRole('link',{name:'Invalid'}).click()
  await alert.filter({hasText:'Invalid PDF page'}).waitFor()
  await button('Back').click()
  await page.getByRole('link',{name:'Outside'}).click()
  await alert.filter({hasText:'Page 8 is outside this PDF'}).waitFor()
  await report(app,8)
  await (await current(page,8)).getByText('Sheet 8').waitFor()
  unlinkSync(join(root,path))
  service.workspace.poll()
  await alert.filter({hasText:'File unavailable'}).waitFor()
  assert.equal(await page.locator('.pdf-reader canvas').count(),0)
  await file('Damaged.pdf').click()
  await alert.filter({hasText:'Could not open this PDF'}).waitFor()
  await file('Locked.pdf').click()
  await alert.filter({hasText:'password-protected'}).waitFor()
})

test('Chat and window commands can open specific PDF pages while views open the whole file',async t => {
  const control = controller()
  const app = await windowTest(t,{'Home.md':'Start',[chat]:transcript},{},control.driver)
  const {page,file,button,service} = app
  let window = ''
  page.on('request',req => { if (req.url().endsWith('/api')) window = req.postDataJSON().window })
  await report(app)
  await file('Home').click()
  await button('Edit Markdown').waitFor()
  await helpers(service,()=>window).send('reader')
  const inspect = () => control.turn.call({action:'inspect',args:{}}) as Promise<{revision:number}>
  async function command(action:string,args:object) {
    const {revision} = await inspect()
    return control.turn.call({action:'command',args:{revision,action,args}}) as Promise<{error?:string}>
  }
  assert.equal((await command('conversation',{conversation:'c',message:'m'})).error,undefined)
  await page.getByRole('link',{name:'Station'}).click()
  await current(page,5)
  await page.getByRole('link',{name:'Report'}).click()
  await current(page,1)
  for (const args of [{path,page:0},{path,page:2,selection:[0,1]},{path:'Home.md',page:2},{path:path+'#page=2'}])
    await assert.rejects(command('open',args),/Invalid arguments for command/)
  assert.equal((await command('open',{path,page:4})).error,undefined)
  await (await current(page,4)).getByText('Sheet 4').waitFor()
  assert.doesNotMatch(JSON.stringify(await inspect()),/Sheet 4/)
  assert.deepEqual(viewOperation({action:'open',name:'Open',description:'Open',args:{path}}),
    {action:'open',args:{path}})
  for (const args of [{path,base:'stale'},{path,selection:[0,1]},{path,page:2},{path:'Home.md',page:2}])
    assert.throws(() => viewOperation({action:'open',name:'Open',description:'Open',args}))
})
