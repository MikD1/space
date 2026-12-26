import test from 'node:test'
import assert from 'node:assert/strict'
import type { FrameLocator, Locator, Page } from 'playwright'
import { readingFixture, projectFixture } from './view-fixtures.ts'
import { windowTest } from './browser.ts'
import { serializeCustom, serializeMetadata } from '../shared/views.ts'

const narrow = {viewport:{width:320,height:680}, timezoneId:'UTC'}
async function open(page: Page, title: string) {
  await page.getByRole('button', {name:'Search Space', exact:true}).click()
  await page.getByRole('button', {name:'Views', exact:true}).click()
  await page.getByRole('option', {name:title, exact:true}).click()
  return page.frameLocator('iframe')
}

async function fits(frame: FrameLocator) {
  const size = await frame.locator('html').evaluate(node => [node.scrollWidth, node.clientWidth])
  assert.equal(size[0], size[1], 'View must fit the frame without horizontal scrolling')
  assert.equal(await frame.getByRole('alert', {includeHidden:true}).textContent(), '')
}

test('Space and custom views reserve room for one inset arrow on dropdowns', async t => {
  const {page,button} = await windowTest(t, {
    '.space/views/choices/view.md':serializeMetadata({name:'Choices',implementation:'choices',settings:{}}),
    '.space/views/choices/index.html':`
      <select aria-label="Plain"><option>All</option></select>
      <select aria-label="Custom" style="background: white"><option>All</option></select>
      <select multiple></select><select size="2"></select>`,
    '.space/views/choices/styles.css':'select { background: white; padding: 4px }',
    '.space/views/choices/view.js':`
      document.body.append(Space.ui.menu('Sort', ['Title'], 'Title', () => {}),
        Space.ui.filter('Status', ['All'], 'All', () => {}))`
  }, {}, {
    async connect() { return [{model:'first',displayName:'First model',isDefault:true,defaultEffort:'xhigh',efforts:['xhigh']}] },
    async run() { assert.fail('No model call expected') }
  })
  async function checkArrow(field:Locator) {
    const style = await field.evaluate(node => {
      const {appearance,backgroundImage,backgroundPosition,backgroundRepeat,paddingInlineEnd} = getComputedStyle(node)
      return {appearance,backgroundImage,backgroundPosition,backgroundRepeat,paddingInlineEnd}
    })
    assert.equal(style.appearance,'none')
    assert.match(style.backgroundImage,/data:image\/svg\+xml/)
    assert.equal(style.backgroundRepeat,'no-repeat')
    assert.equal(style.backgroundPosition,'calc(100% - 6px) 50%')
    assert.ok(parseFloat(style.paddingInlineEnd) >= 28)
  }
  await button('Settings').click()
  const chat = page.getByRole('group',{name:'Chat'})
  assert.ok(await chat.getByLabel('Model').isDisabled())
  await checkArrow(chat.getByLabel('Model'))
  await button('Connect Codex').click()
  await chat.getByLabel('Reasoning').locator('option[value=xhigh]:checked').waitFor({state:'attached'})
  await checkArrow(chat.getByLabel('Reasoning'))
  await page.keyboard.press('Escape')
  const frame = await open(page,'Choices')
  for (const label of ['Plain','Sort','Status']) await checkArrow(frame.getByLabel(label))
  assert.equal(await frame.getByLabel('Custom').evaluate(node => getComputedStyle(node).appearance),'auto')
  assert.deepEqual(await frame.getByRole('listbox').evaluateAll(nodes =>
    nodes.map(node => getComputedStyle(node).backgroundImage)),['none','none'])
  await button('Save view').click()
  const folder = page.getByRole('dialog',{name:'Save view'}).getByLabel('Folder')
  await checkArrow(folder)
  await page.emulateMedia({forcedColors:'active'})
  assert.deepEqual(await folder.evaluate(node => {
    const {appearance,backgroundImage} = getComputedStyle(node)
    return [appearance,backgroundImage]
  }),['auto','none'])
})

test('book covers and filters work from the keyboard, including with a missing default source', async t => {
  const {page, read} = await windowTest(t, {
    ...readingFixture().files,
    'Other.md':'# Books\n- [ ] Zen — Aiko\n- [x] Artemis — Zoe\n- [ ] A very long book title — Yuki'
  }, narrow)
  const frame = await open(page, 'Reading list')
  await frame.getByText(/Choose a source note/).waitFor()
  await fits(frame)
  await frame.getByLabel('Source').selectOption('Other.md')
  const covers = frame.getByRole('article')
  await covers.nth(2).waitFor()
  assert.deepEqual(await covers.evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label'))),
    ['A very long book title','Artemis','Zen'])
  await fits(frame)
  const filter = frame.getByLabel('Filter')
  await filter.press('ArrowDown')
  await frame.getByText('2 books', {exact:true}).waitFor()
  assert.equal(await filter.inputValue(), 'Unread')
  assert.ok(await filter.evaluate(select => document.activeElement === select))
  const zen = frame.getByRole('button',{name:'Select Zen'})
  await zen.press('Enter')
  assert.equal(await zen.getAttribute('aria-pressed'),'true')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await frame.getByText('1 book', {exact:true}).waitFor()
  assert.match(read('Other.md'), /- \[x\] Zen — Aiko/)
})

test('task rows bind keyboard actions, dates and project groups to the original note', async t => {
  const task = 'A-long-task-without-a-convenient-word-break'
  const {page, read} = await windowTest(t, {...projectFixture(),'Root.md': '- [ ] ' + task}, narrow)
  const frame = await open(page, 'Project groups')
  await frame.getByText(/No open tasks/).waitFor()
  await fits(frame)
  await frame.getByLabel('Source').selectOption('')
  const complete = frame.getByRole('checkbox', {name:'Complete ' + task})
  await complete.nth(1).waitFor()
  assert.equal(await complete.count(), 2)
  await fits(frame)
  const dates = frame.getByRole('button', {name:'Set due date'})
  await dates.first().press('Enter')
  const dialog = frame.getByRole('dialog')
  await dialog.getByLabel('Due date').fill('2026-12-31')
  await dialog.getByRole('button', {name:'Apply date'}).click()
  const postpone = frame.getByRole('button', {name:'Postpone one day'})
  await postpone.nth(1).waitFor()
  assert.equal(read('Root.md'), '- [ ] ' + task + ' 📅 2026-12-31')
  await postpone.nth(1).press('Enter')
  await frame.locator('[title="2027-01-01"]').nth(1).waitFor()
  assert.equal(read('Root.md'), '- [ ] ' + task + ' 📅 2027-01-01')
  await complete.first().press('Space')
  await frame.getByText(/No open tasks/).waitFor()
  assert.equal(read('Root.md'), '- [x] ' + task + ' 📅 2027-01-01')
})

test('one completion and undo update both groups, saved project overview follows later edits', async t => {
  const path = 'Projects/Apartment.md'
  const note = '- [ ] Choose a faucet 📅 2026-12-21\n- [ ] Order samples 📅 2026-12-23\n- [ ] Budget'
  const {page, read, button, put, service} = await windowTest(t, {...projectFixture(),[path]:note, 'Other.md':'- [ ] Elsewhere'}, narrow)
  await page.clock.setFixedTime(new Date('2026-12-21T11:00:00Z'))
  const frame = await open(page, 'Project groups')
  const faucet = frame.getByRole('checkbox', {name:'Complete Choose a faucet'})
  await faucet.nth(1).waitFor()
  await button('Save view').click()
  const modal = page.getByRole('dialog',{name:'Save view'})
  await modal.getByLabel('Folder').selectOption('Projects')
  await modal.getByRole('button',{name:'Save view'}).click()
  await modal.waitFor({state:'detached'})
  await faucet.nth(1).waitFor()
  assert.match(read('Projects/Project groups.view.md'), /"folder":"Projects"/)
  assert.equal(await frame.getByText('Elsewhere').count(),0)
  assert.deepEqual(await frame.locator('h2').allTextContents(), ['Today1','Later this week1','Other times1','By project'])
  await faucet.nth(1).click()
  await faucet.first().waitFor({state:'detached'})
  assert.equal(read(path), note.replace('[ ]','[x]'))
  assert.equal(service.workspace.history.rows().filter(row => row.action === 'task').length,1)
  await button('Undo').click()
  await faucet.nth(1).waitFor()
  assert.equal(read(path), note)
  put(path, note + '\n- [ ] Order a sink')
  await page.reload()
  await frame.getByRole('checkbox',{name:'Complete Order a sink'}).nth(1).waitFor()
  await frame.getByRole('button',{name:'Order a sink'}).first().press('Enter')
  await page.locator('.source-hit').filter({hasText:'Order a sink'}).waitFor()
  await button('Back').click()
  await faucet.nth(1).waitFor()
})

test('a live update outside the task folder preserves the focused row and its keyboard action', async t => {
  const {page, put, service} = await windowTest(t, {...projectFixture(),'Projects/Apartment.md':'- [ ] Order a sink'}, narrow)
  const frame = await open(page, 'Project groups')
  const target = frame.getByRole('button',{name:'Order a sink'}).nth(1)
  await target.focus()
  put('Elsewhere/Note.md','- [ ] Another task')
  service.workspace.poll()
  await frame.locator('option[value="Elsewhere"]').waitFor({state:'attached'})
  assert.ok(await target.evaluate(node => node === document.activeElement))
  await page.keyboard.press('Enter')
  await page.locator('.source-hit').filter({hasText:'Order a sink'}).waitFor()
})

test('icon buttons and a referenced image work in a custom card', async t => {
  const gallery = {name:'Gallery',implementation:'gallery',settings:{source:'Photos.md'}}
  const {page,file} = await windowTest(t, {
    'Photos.md':'# Photos\n![Photo](one.gif)',
    'one.gif':Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64'),
    'Gallery.view.md':serializeCustom(gallery),
    '.space/views/gallery/index.html':'<main></main>',
    '.space/views/gallery/styles.css':'',
    '.space/views/gallery/view.md':serializeMetadata(gallery),
    '.space/views/gallery/view.js':`
      const {ui} = Space
      ui.imagePreview(Space.settings.source, 'one.gif', 'A photo').then(img => {
        const hide = ui.iconButton('close', 'Hide photo', () => img.hidden = true)
        document.querySelector('main').append(ui.card(img, hide))
      })`
  })
  await file('Gallery').click()
  const frame = page.frameLocator('iframe')
  const image = frame.getByRole('img',{name:'A photo'})
  await image.waitFor()
  assert.equal(await image.evaluate(async node => {
    const img = node as HTMLImageElement
    await img.decode()
    return img.naturalWidth
  }),1)
  const hide = frame.getByRole('button',{name:'Hide photo'})
  assert.equal(await hide.getAttribute('title'),'Hide photo')
  await hide.press('Enter')
  await image.waitFor({state:'hidden'})
})

test('a still-visible listener cannot use a later publication of the same name', async t => {
  const changes = {name:'Changes',implementation:'changes',settings:{}}
  const {page, file, read, service} = await windowTest(t, {
    'Changes.view.md':serializeCustom(changes),
    '.space/views/changes/index.html':'<main></main><output></output>',
    '.space/views/changes/styles.css':'',
    '.space/views/changes/view.md':serializeMetadata(changes),
    '.space/views/changes/view.js':`
      const {ui} = Space
      const status = document.querySelector('output')
      async function render(path) {
        const actions = ui.controls(error => status.textContent = error.message)
        const label = 'Create ' + path
        const invoke = actions.bind({
          name: 'create', description: label, action:'save', args:{path, base:'absent', text:label}
        })
        await actions.publish()
        document.querySelector('main').append(ui.button(label, invoke))
      }
      render('A.md').then(() => render('B.md'))`
  })
  await file('Changes').click()
  const frame = page.frameLocator('iframe')
  const latest = frame.getByRole('button',{name:'Create B.md'})
  await latest.waitFor()
  await frame.getByRole('button',{name:'Create A.md'}).click()
  await frame.getByText(/These controls have changed/).waitFor()
  assert.equal(service.workspace.history.rows().length,0)
  await latest.click()
  await file('B').waitFor()
  assert.equal(read('B.md'),'Create B.md')
  assert.equal(service.workspace.history.rows().length,1)
})
