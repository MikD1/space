import test from 'node:test'
import assert from 'node:assert/strict'
import type { Locator } from 'playwright'
import { windowTest } from './browser.ts'

async function diagram(image:Locator) {
  const src = await image.evaluate(async (img:HTMLImageElement) => {
    await img.decode()
    return img.src
  })
  assert.ok(src.startsWith('data:image/svg+xml'))
  return decodeURIComponent(src.slice(src.indexOf(',') + 1))
}

test('the reader displays independent, inert Mermaid images and keeps failed blocks as code', async t => {
  const source = [
    '```mermaid',
    'flowchart LR',
    '  A[Checkpoint] --> B["<img src=\'https://example.invalid/icon.png\'>"]',
    '  click A "https://example.invalid"',
    '```',
    '```mermaid', 'flowchart LR', '  A --> [', '```',
    '~~~Mermaid', 'sequenceDiagram', '  Alice->>Bob: Hello!', '~~~',
    '```text', 'graph TD', '  A --> B', '```'
  ].join('\n')
  const {page,button,file,read} = await windowTest(t,{'Map.md':source},{viewport:{width:360,height:720}})
  await button('Show Files').click()
  await file('Map').click()
  const note = page.getByRole('article',{name:'Reading mode'})
  const images = note.getByRole('img',{name:'Mermaid diagram'})
  await images.nth(1).waitFor()
  assert.match(await diagram(images.first()),/Checkpoint/)
  assert.match(await diagram(images.nth(1)),/Hello!/)
  assert.equal(await note.locator('a, svg.mermaid, iframe, img:not([alt="Mermaid diagram"])').count(),0)
  await note.getByRole('status').filter({hasText:'Could not render Mermaid diagram. Line 2.'}).waitFor()
  assert.deepEqual(await note.locator('pre code').allTextContents(),['flowchart LR\n  A --> [','graph TD\n  A --> B'])
  const fitted = (await images.first().boundingBox())!.width
  await button('Show full-size diagram').first().click()
  await button('Fit diagram to note').waitFor()
  assert.ok((await images.first().boundingBox())!.width > fitted)
  assert.ok(await note.evaluate(el => el.scrollWidth <= el.clientWidth))
  await button('Fit diagram to note').press('Enter')
  assert.equal((await images.first().boundingBox())!.width,fitted)
  assert.equal(read('Map.md'),source)
})

test('search selects diagram source for editing and reading renders the saved revision', async t => {
  const source = '# Plan\r\n\r\n```mermaid\r\nflowchart LR\r\n  A[Draft] --> B[Review]\r\n```\r\n'
  const {page,button,file,read} = await windowTest(t,{'Plan.md':source})
  await file('Plan').click()
  const image = page.getByRole('img',{name:'Mermaid diagram'})
  assert.match(await diagram(image),/Review/)
  await button('Search Space').click()
  await page.getByRole('combobox',{name:'Search Space'}).fill('Review')
  await page.getByRole('option').filter({hasText:'Plan'}).click()
  await page.getByRole('textbox',{name:'Markdown'}).waitFor()
  await page.waitForFunction(() => window.getSelection()?.toString() === 'Review')
  await page.keyboard.insertText('Published')
  await button('Read note').click()
  assert.match(await diagram(image),/Published/)
  assert.equal(read('Plan.md'),source.replace('Review','Published'))
})
