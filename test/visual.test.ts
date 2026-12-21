import test from 'node:test'
import assert from 'node:assert/strict'
import { windowTest } from './browser.ts'

test('offline Inter, responsive panels and active document across window sizes', async t => {
  const {page,button,tab} = await windowTest(t,{
    'Apartment.md':'# Apartment\n\nLatin Кириллица',
    'Long document title that needs scrolling.md':'Another note'
  },{viewport:{width:1280,height:900}})
  await button('Search Space').click()
  await page.getByRole('option',{name:'Open tasks'}).click()
  await tab('Tasks').waitFor()
  await button('New tab').click()
  const query = page.getByRole('combobox',{name:'Search Space'})
  await query.fill('apart')
  const hit = page.locator('.match-title mark')
  await hit.waitFor()
  assert.equal(await hit.textContent(),'Apart')
  assert.equal(await hit.evaluate(el => getComputedStyle(el).backgroundColor),'rgb(255, 234, 171)')
  assert.equal((await page.locator('.chooser').boundingBox())!.width,646)
  assert.equal((await query.boundingBox())!.height,36)
  await query.press('ArrowDown')
  await query.press('Enter')
  await tab('Apartment').waitFor()
  assert.equal(await tab('Tasks').getAttribute('aria-selected'),'false')
  await page.getByText('Latin Кириллица').waitFor()
  await page.evaluate(() => document.fonts.ready)

  // Check glyphs that Chromium actually drew, including the Cyrillic subset.
  const session = await page.context().newCDPSession(page)
  await session.send('DOM.enable')
  await session.send('CSS.enable')
  const root = (await session.send('DOM.getDocument')).root.nodeId
  const {nodeId} = await session.send('DOM.querySelector',{nodeId:root,selector:'article.note p span'})
  const {fonts} = await session.send('CSS.getPlatformFontsForNode',{nodeId})
  assert.ok(fonts.reduce((n,f) => n + f.glyphCount,0) >= 14)
  assert.ok(fonts.every(f => f.isCustomFont && f.familyName === 'Inter'))
  await session.detach()

  const heading = page.locator('article.note h1')
  const width = async (selector:string) => (await page.locator(selector).boundingBox())!.width
  assert.equal((await heading.boundingBox())!.y,122)
  await button('Chat').click()
  assert.equal(await width('.chat'),427)
  const divider = page.getByRole('separator',{name:'Resize Chat'})
  await divider.press('ArrowLeft')
  assert.ok(await width('.chat') > 427)
  await divider.dblclick()
  assert.equal(await width('.chat'),427)
  await page.setViewportSize({width:1280,height:720})
  assert.equal((await heading.boundingBox())!.y,106)
  await page.setViewportSize({width:900,height:768})
  await button('Show Files').waitFor()
  assert.equal(await width('main'),580)
  await button('Show Files').click()
  await page.locator('.backdrop').click()
  await button('Show Files').waitFor()
  assert.equal(await width('.chat'),320)
  await page.setViewportSize({width:390,height:844})
  assert.equal(await width('.chat'),390)
  await page.keyboard.press('Escape')
  await button('Chat').waitFor()
  assert.equal(await page.locator('.tabstrip').evaluate(el => el.scrollWidth <= el.clientWidth),true)
  assert.equal(await heading.evaluate(el => getComputedStyle(el).fontSize),'29px')
  await button('New tab').click()
  assert.ok(Math.abs((await page.locator('.chooser').boundingBox())!.y - 42.2) < 1)
  assert.equal(await query.evaluate(el => getComputedStyle(el).fontSize),'16px')
  await query.fill('document')
  await page.locator('.match-title mark').click()
  await page.waitForFunction(() => {
    const strip = document.querySelector('.tabstrip')!
    const active = strip.querySelector('.tab[aria-current]')!
    return strip.scrollLeft > 0 && active.getBoundingClientRect().right <= strip.getBoundingClientRect().right + 1
  })
})

test('links and mentions show distinct previews and support keyboard selection', async t => {
  const {page,button,file} = await windowTest(t,{
    'Plan.md':'# Plan\n\nTrip', 'A/Kyoto.md':'# Kyoto\n\nCity temples', 'B/Kyoto.md':'Travel pass'
  })
  await file('Plan').click()
  await button('Search Space').click()
  const input = page.getByRole('combobox',{name:'Search Space'})
  await input.fill('@Kyo')
  const mentions = page.getByRole('listbox',{name:'Mention a note'})
  await mentions.getByText('Travel pass').waitFor()
  assert.equal((await mentions.getByRole('option',{name:'A/Kyoto'}).boundingBox())!.height,60.5)
  await input.press('ArrowDown')
  assert.equal(await input.getAttribute('aria-activedescendant'),
    await mentions.getByRole('option',{name:'B/Kyoto'}).getAttribute('id'))
  await input.press('Enter')
  assert.equal(await input.inputValue(),'@B/Kyoto ')
  await input.press('Escape')
  await button('Edit Markdown').click()
  const editor = page.locator('.cm-content')
  await editor.press('Control+End')
  await page.keyboard.type(' [[Kyo')
  const list = page.locator('.cm-tooltip-autocomplete')
  await list.getByText('City temples').waitFor()
  assert.equal((await list.locator('li').first().boundingBox())!.height,60.5)
  // CodeMirror ignores navigation during its initial 75 ms interaction delay.
  await page.waitForTimeout(100)
  await page.keyboard.press('ArrowDown')
  await list.locator('li[aria-selected]').getByText('Travel pass').waitFor()
  await page.keyboard.press('Enter')
  await list.waitFor({state:'hidden'})
  assert.match(await editor.innerText(),/\[\[B\/Kyoto\]\]/)
})
