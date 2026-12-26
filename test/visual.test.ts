import test from 'node:test'
import assert from 'node:assert/strict'
import { writeTranscript } from '../shared/search.ts'
import { windowTest } from './browser.ts'

test('offline Inter, responsive panels and active document across window sizes', async t => {
  const {page,button,tab} = await windowTest(t,{
    'Apartment.md':'# Apartment\n\nLatin Кириллица',
    'Long document title that needs scrolling.md':'Another note'
  },{viewport:{width:1280,height:900}})
  await button('Search Space').click()
  await button('Views').click()
  await page.getByRole('option',{name:'Tasks',exact:true}).click()
  await tab('Tasks').waitFor()
  await button('Search Space').click()
  const query = page.getByRole('combobox',{name:'Search Space'})
  await query.fill('apart')
  const hit = page.locator('.match-title mark')
  await hit.waitFor()
  assert.equal(await hit.textContent(),'Apart')
  assert.equal(await hit.evaluate(el => getComputedStyle(el).backgroundColor),'rgb(255, 234, 171)')
  assert.equal((await page.locator('.chooser').boundingBox())!.width,646)
  assert.equal((await query.boundingBox())!.height,36)
  await query.press('Escape')
  await button('New tab').click()
  await tab('New tab').waitFor()
  assert.equal(await page.locator('.nav').count(),0)
  await button('Open note').click()
  const picker = page.getByRole('dialog',{name:'Open note'})
  await picker.getByRole('button',{name:'Apartment.md'}).press('Enter')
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
  await button('Show Files').press('Enter')
  assert.ok(await page.locator('.files').evaluate(el => el.contains(document.activeElement)))
  assert.ok(await page.locator('main').evaluate(el => el instanceof HTMLElement && el.inert))
  assert.ok(await page.locator('.chat').evaluate(el => el instanceof HTMLElement && el.inert))
  await page.locator('.backdrop').click()
  await button('Show Files').waitFor()
  assert.equal(await width('.chat'),320)
  await page.setViewportSize({width:390,height:844})
  assert.equal(await width('.chat'),390)
  await page.keyboard.press('Escape')
  await button('Chat').press('Enter')
  await page.keyboard.press('Tab')
  assert.ok(await page.locator('.chat').evaluate(el => el.contains(document.activeElement)))
  assert.ok(await page.locator('main').evaluate(el => el instanceof HTMLElement && el.inert))
  await page.keyboard.press('Escape')
  await button('Chat').waitFor()
  assert.ok(await tab('Apartment').evaluate(el => document.activeElement === el))
  assert.equal(await page.locator('.tabstrip').evaluate(el => el.scrollWidth <= el.clientWidth),true)
  assert.equal(await heading.evaluate(el => getComputedStyle(el).fontSize),'29px')
  await button('Search Space').click()
  assert.ok(Math.abs((await page.locator('.chooser').boundingBox())!.y - 42.2) < 1)
  assert.equal(await query.evaluate(el => getComputedStyle(el).fontSize),'16px')
  await query.fill('document')
  await page.locator('.match-title mark').click({modifiers:['Control']})
  await page.waitForFunction(() => {
    const strip = document.querySelector('.tabstrip')!
    const active = strip.querySelector('.tab[aria-current]')!
    return strip.scrollLeft > 0 && active.getBoundingClientRect().right <= strip.getBoundingClientRect().right + 1
  })
})

test('New tab stays beside the last tab when a long title is truncated', async t => {
  const title = 'Принятие решений в неопределенности — Правила и предубеждения'
  const {page,button,tab,file} = await windowTest(t,{[title+'.md']:''},{viewport:{width:1280,height:900}})
  const plus = button('New tab')
  const tabs = page.locator('.tab')
  const checkLayout = async (width:number) => {
    assert.equal((await tabs.first().boundingBox())!.width,width)
    const last = (await tabs.last().boundingBox())!
    assert.equal((await plus.boundingBox())!.x - (last.x + last.width),7)
  }
  await file(title).click()
  await tab(title).waitFor()
  await page.evaluate(() => document.fonts.ready)
  await checkLayout(212)
  await plus.click()
  await tab('New tab').waitFor()
  await checkLayout(184)
  await button('Close New tab').click()
  await tab('New tab').waitFor({state:'detached'})
  await page.setViewportSize({width:320,height:720})
  await button('Show Files').waitFor()
  assert.ok(await page.locator('.tabstrip').evaluate(el => el.scrollWidth <= el.clientWidth))
  await button('Close ' + title).click()
  await tab(title).waitFor({state:'detached'})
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

test('long duplicate folders, quotes and multiline chat matches stay readable on a phone', async t => {
  const folder = 'A long path with components 101'
  const {page,button,file} = await windowTest(t,{
    'A long path with components 100/Kyoto.md':'',
    [folder+'/Kyoto.md']:'City temples',
    '.space/chats/archive.md':writeTranscript({id:'archive',title:'Japan',messages:[
      {role:'assistant',id:'reply',text:'Overview\n\n- item 1\n- item 2\n- item 3\n- Sapporo'}
    ]})
  },{viewport:{width:390,height:844}})
  await button('Show Files').click()
  await file(folder).click()
  await file('Kyoto').click()
  await page.getByText('City temples').evaluate(el => window.getSelection()!.setBaseAndExtent(el.firstChild!,0,el.firstChild!,4))
  await button('Search Space').click()
  await page.locator('.quotation').getByText(folder+'/Kyoto').waitFor()
  const input = page.getByRole('combobox',{name:'Search Space'})
  await input.fill('Sapporo')
  const match = page.locator('.excerpt mark')
  await match.waitFor()
  assert.ok(await match.evaluate(el => el.getBoundingClientRect().bottom <= el.parentElement!.getBoundingClientRect().bottom))
  await input.fill('@Kyo')
  const mention = page.locator('.mentions small').getByText(folder)
  assert.ok(await mention.evaluate(el => el.scrollWidth <= el.clientWidth))
  await input.press('Escape')
  await input.press('Escape')
  await button('Edit Markdown').click()
  await page.locator('.cm-content').press('Control+End')
  await page.keyboard.type(' [[Kyo')
  const detail = page.locator('.cm-completionDetail').filter({hasText:folder})
  await detail.waitFor()
  assert.ok(await detail.evaluate(el => el.scrollWidth <= el.clientWidth))
})
