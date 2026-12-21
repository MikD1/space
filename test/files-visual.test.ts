import { test } from 'node:test'
import assert from 'node:assert/strict'
import { windowTest } from './browser.ts'

test('Files keeps inline name controls and keyboard destinations available', async t => {
  const {page, file, button, tab, read} = await windowTest(t, {
    'Projects/Kyoto.md': '# Kyoto', 'Inbox/Plan.md': ''
  }, {viewport: {width: 1280, height: 900}})
  await file('Projects').click()
  await file('Kyoto').click()
  await tab('Kyoto').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const metrics = await file('Kyoto').evaluate(node => ({
    label: node.querySelector('span')!.getBoundingClientRect().left,
    weight: getComputedStyle(node).fontWeight,
    size: getComputedStyle(node).fontSize,
    row: node.getBoundingClientRect().height,
    footer: node.closest('aside')!.querySelector('footer')!.getBoundingClientRect().height
  }))
  assert.deepEqual(metrics, {label: 76, weight: '540', size: '13px', row: 33, footer: 51})

  await file('Projects').hover()
  await button('New note in Projects').click()
  const input = page.getByLabel('Note name', {exact: true})
  assert.ok(await button('Create note').isDisabled())
  await input.fill('Kyoto')
  await button('Create note').click()
  await page.locator('.tree [role=alert]').waitFor()
  assert.equal(await input.getAttribute('aria-invalid'), 'true')
  await button('Cancel new note').click()
  await input.waitFor({state: 'detached'})
  await button('New note at root').click()
  await input.fill('Планы')
  await button('Create note').click()
  await tab('Планы').waitFor()

  await file('Kyoto').press('Shift+F10')
  const menu = page.locator('.file-menu')
  const move = button('Move to')
  assert.equal(await move.getAttribute('aria-expanded'), 'true')
  assert.equal(await menu.getByRole('button', {name:'Rename', exact:true}).locator('kbd').textContent(), 'F2')
  await page.keyboard.press('F2')
  await page.getByLabel('Rename', {exact:true}).press('Escape')
  await file('Kyoto').press('Shift+F10')
  await move.press('Enter')
  assert.ok(await menu.getByText('Workspace root').isHidden())
  await move.press('Enter')
  await move.press('ArrowDown')
  assert.equal(await menu.locator('button:focus').innerText(), 'Workspace root')
  await page.keyboard.press('Enter')
  await page.locator('.tree-item[title="Kyoto.md"]').waitFor()
  assert.equal(read('Kyoto.md'), '# Kyoto')

  await button('New folder').click()
  await page.getByLabel('Folder name').fill('Travel')
  await button('Create folder').click()
  await file('Travel').click()
  await file('Kyoto').dragTo(page.locator('.tree-row:has([title="Travel"]) + .children:empty'))
  await page.locator('.tree-item[title="Travel/Kyoto.md"]').waitFor()
})

test('Files on a short touch screen scrolls long menus and navigates the five-column icon picker', async t => {
  const {page, file, button} = await windowTest(t,
    Object.fromEntries(Array.from({length: 11}, (_, i) => ['Folder ' + i + '/A.md', ''])),
    {hasTouch:true, viewport:{width:390, height:360}})
  await button('Show Files').tap()
  await button('Actions for Folder 0').tap()
  const menu = page.locator('.file-menu')
  assert.equal(await button('Move to').getAttribute('aria-expanded'), 'false')
  await button('Move to').tap()
  await menu.getByText('Folder 9', {exact:true}).scrollIntoViewIfNeeded()
  assert.ok(await menu.evaluate(node => node.scrollTop > 0 && node.getBoundingClientRect().bottom <= innerHeight))
  await button('Change icon').tap()
  await menu.getByText('Icon for “Folder 0”').waitFor()
  assert.equal(await button('Use default').getAttribute('aria-pressed'), 'true')
  await button('Archive').press('ArrowDown')
  assert.equal(await menu.locator('button:focus').getAttribute('aria-label'), 'Calendar')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await file('Folder 0').locator('.lucide-camera').waitFor()
  await file('Folder 0').press('Shift+F10')
  await button('Change icon').click()
  assert.equal(await menu.locator('button:focus[aria-pressed=true]').getAttribute('aria-label'), 'Camera')
  await button('Use default').tap()
  await file('Folder 0').locator('.lucide-folder-closed').waitFor()
})
