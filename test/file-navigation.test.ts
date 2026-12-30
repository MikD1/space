import { test } from 'node:test'
import assert from 'node:assert/strict'
import { windowTest } from './browser.ts'

test('Files respects manual collapse and follows links, Back and Forward by full path', async t => {
  const {page, file, button, tab, put, service} = await windowTest(t, {
    'Travel/Japan/Kyoto.md': '[[Travel/Transport/Rail passes]]',
    'Travel/Transport/Rail passes.md': 'Current route',
    'Archive/Rail passes.md': 'Old route',
    '.space/Private/Hidden.md': 'Hidden'
  })
  const active = page.locator('.tree-item[aria-current]')
  await file('Travel').waitFor()
  await button('Expand all folders').press('Enter')
  assert.equal(await file('Rail passes').count(), 2)
  assert.ok(await file('Hidden').isHidden())
  await button('Collapse all folders').press('Space')
  await file('Travel').click()
  assert.equal(await file('Japan').getAttribute('aria-expanded'), 'false')
  assert.equal(await file('Transport').getAttribute('aria-expanded'), 'false')
  await file('Japan').click()
  await file('Kyoto').click()
  const link = page.getByRole('link', {name:'Rail passes'})
  await link.waitFor()
  await button('Collapse all folders').click()
  assert.equal(await tab('Kyoto').getAttribute('aria-selected'), 'true')
  assert.equal(service.workspace.history.rows().length, 0)
  put('Refresh.md', 'Another note')
  service.workspace.poll()
  await file('Refresh').waitFor()
  assert.equal(await file('Travel').getAttribute('aria-expanded'), 'false')
  await file('Archive').click()
  assert.equal(await active.getAttribute('title'), 'Archive')
  await link.press('Enter')
  await tab('Rail passes').waitFor()
  assert.ok(await page.locator('article.note').evaluate(el => el === document.activeElement))
  assert.equal(await active.getAttribute('title'), 'Travel/Transport/Rail passes.md')
  assert.equal(await file('Archive').getAttribute('aria-expanded'), 'true')
  assert.equal(await file('Japan').getAttribute('aria-expanded'), 'false')
  await button('Back').click()
  await tab('Kyoto').waitFor()
  assert.equal(await active.getAttribute('title'), 'Travel/Japan/Kyoto.md')
  await button('Collapse all folders').click()
  await button('Forward').click()
  await tab('Rail passes').waitFor()
  assert.equal(await active.getAttribute('title'), 'Travel/Transport/Rail passes.md')
  assert.equal(await file('Archive').getAttribute('aria-expanded'), 'false')
})

test('collapsing and expanding the tree keeps the insertion point in a live draft', async t => {
  const {page, file, button, read} = await windowTest(t, {'Trip/Route.md':'Start'})
  await file('Trip').click()
  await file('Route').click()
  await button('Edit Markdown').click()
  const editor = page.getByRole('textbox',{name:'Markdown'})
  await editor.press('Control+End')
  await page.keyboard.insertText(' here')
  await button('Collapse all folders').click()
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  await button('Expand all folders').click()
  await page.keyboard.insertText('.')
  assert.equal(await editor.innerText(),'Start here.')
  await page.keyboard.press('Control+s')
  await t.waitFor(() => assert.equal(read('Trip/Route.md'),'Start here.'))
  assert.equal(await file('Trip').getAttribute('aria-expanded'),'true')
})

test('Files scrolls a long tree on search, tab activation while hidden, restore and creation', async t => {
  const {page, file, button, tab, service, put, read} = await windowTest(t, {
    ...Object.fromEntries(Array.from({length: 30}, (_, i) => ['Folder ' + i + '/A.md', ''])),
    'Travel/Transport/Route.md': 'Journey\n\n'.repeat(60) + 'connection',
    'Overview.md': 'Overview'
  }, {viewport:{width:1280, height:480}})
  const tree = page.locator('.tree')
  const visible = async (path: string) => {
    const row = tree.locator('.tree-item[aria-current="page"]')
    assert.equal(await row.getAttribute('title'), path)
    assert.ok(await row.evaluate(node => {
      const bounds = node.closest('.tree')!.getBoundingClientRect()
      const rect = node.getBoundingClientRect()
      return rect.top >= bounds.top && rect.bottom <= bounds.bottom
    }))
  }
  await button('Search Space').click()
  await page.getByRole('combobox', {name:'Search Space'}).fill('connection')
  await page.getByRole('option').filter({hasText:'Route'}).click()
  await page.waitForFunction(() => window.getSelection()?.toString() === 'connection')
  await visible('Travel/Transport/Route.md')
  assert.ok(await page.locator('article.note').evaluate(el => el.scrollTop > 0))
  assert.equal(await page.locator('.files :focus').count(), 0)
  await tree.evaluate(el => { el.scrollTop = 0 })
  put('Refresh.md', 'Unrelated')
  service.workspace.poll()
  await file('Refresh').waitFor()
  assert.equal(await tree.evaluate(el => el.scrollTop), 0)

  await file('Overview').click({modifiers:['Control']})
  await tab('Overview').waitFor()
  await button('Collapse all folders').click()
  await button('Hide Files').click()
  await tab('Route').click()
  await page.locator('.tab[aria-current] [title="Travel/Transport/Route.md"]').waitFor()
  assert.ok(await tree.isHidden())
  await button('Show Files').click()
  await visible('Travel/Transport/Route.md')
  await t.waitFor(() => {
    const tabs = JSON.parse(read('.space/tabs.json'))
    assert.deepEqual(tabs.targets, ['file:Travel/Transport/Route.md', 'file:Overview.md'])
    assert.equal(tabs.active, 0)
  })
  await page.reload()
  await visible('Travel/Transport/Route.md')
  await button('New note at root').click()
  const name = page.getByLabel('Note name', {exact:true})
  await name.fill('Weekend')
  await name.press('Enter')
  await tab('Weekend').waitFor()
  await visible('Weekend.md')
  await page.locator('.cm-content:focus').waitFor()
})
