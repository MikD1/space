import test from 'node:test'
import assert from 'node:assert/strict'
import { writeTranscript } from '../shared/search.ts'
import { openChangeHistory, windowTest } from './browser.ts'
import { connectFixture } from './fixture.ts'

test('Chat shows the disclosure, real previews and keyboard controls for reviewing edits', async t => {
  const title = 'Sort these notes and leave the itinerary with the other plans'
  const answer = 'Saved the itinerary and the reading list.'
  const {page,button} = await windowTest(t,{
    '.space/chats/archive.md':writeTranscript({id:'archive',title:'Archived',messages:[
      {role:'user',id:'question',text:'When?'},
      {role:'assistant',id:'reply',text:'Tomorrow.'}
    ]})
  },{viewport:{width:1280,height:900}},{
    connect:connectFixture,
    async run({call,completed}) {
      for (const name of ['Itinerary','Reading']) await call({
        action:'save',op:name,requested:true,args:{path:name+'.md',text:name,base:'absent'}
      })
      completed(answer,{id:'answer'})
    }
  })
  const chat = page.getByRole('complementary',{name:'Chat'})
  await button('Chat').click()
  await page.evaluate(() => document.fonts.ready)
  const intro = chat.locator('.intro')
  await intro.getByText(/model receives/).waitFor()
  await intro.getByText(/read GitHub repositories from any workspace/).waitFor()
  assert.equal(await intro.getByRole('button',{name:'Connect Codex'}).evaluate(el => el.clientHeight),37)
  await button('Connect Codex').click()
  await chat.getByLabel('Message Codex').fill(title)
  const send = button('Send')
  assert.deepEqual(await send.evaluate(el => [el.clientWidth,el.clientHeight]),[30,30])
  await send.press('Enter')
  await chat.getByRole('article',{name:'Codex'}).getByText(answer).waitFor()
  assert.ok(await chat.getByTitle('Codex connected').evaluate(el => el.clientHeight < 24))
  const message = chat.getByRole('article',{name:'You'})
  const copy = message.getByRole('button',{name:'Copy message link'})
  await copy.focus()
  await page.mouse.move(0,0)
  assert.equal(await copy.evaluate(el => getComputedStyle(el).opacity),'1')
  await button('View changes').press('Enter')
  assert.equal(await button('Hide changes').getAttribute('aria-expanded'),'true')
  await button('Hide changes').press('Enter')
  assert.equal(await button('View changes').getAttribute('aria-expanded'),'false')
  const switcher = button('Chat history')
  assert.equal(await switcher.getAttribute('title'),title)
  assert.ok(await switcher.getByText(title).evaluate(el => el.scrollWidth > el.clientWidth))
  await switcher.press('Enter')
  assert.ok(await button('Back to chat').evaluate(el => el === document.activeElement))
  await page.keyboard.press('Space')
  assert.ok(await switcher.evaluate(el => el === document.activeElement))
  await chat.getByRole('article',{name:'Codex'}).getByText(answer).waitFor()
  await switcher.press('Enter')
  await button(title).getByText(answer).waitFor()
  assert.ok(await button(title).locator('time').getAttribute('datetime'))
  await button('Archived').getByText('Tomorrow.').waitFor()
  assert.equal(await button('Archived').locator('time').count(),0)
  await button('New chat').press('Enter')
  assert.equal(await switcher.textContent(),'Chat')
  await switcher.press('Space')
  await button(title).press('Enter')
  assert.equal(await switcher.textContent(),title)
  await button('Hide Chat').click()
  await openChangeHistory(page)
  await page.getByLabel('History scope').selectOption('Itinerary.md')
  const history = page.locator('.timeline')
  await history.getByRole('heading',{name:'Change history'}).getByText('Itinerary',{exact:true}).waitFor()
  assert.equal(await history.locator('h2').count(),1)
  await history.getByRole('button',{name:/Codex · 1 change/}).click()
  assert.equal(await history.getByRole('button',{name:'Undo all'}).count(),0)
  await history.getByRole('button',{name:/Itinerary.md.*save/}).click()
  await history.getByText('+ Itinerary').waitFor()
})

test('touch switches chats, searches conversations and starts a new chat from the list', async t => {
  const {page,button} = await windowTest(t,{
    '.space/chats/archive.md':writeTranscript({id:'archive',title:'Archived',messages:[
      {role:'user',id:'question',text:'When?'}
    ]})
  },{viewport:{width:320,height:680},hasTouch:true})
  const switcher = button('Chat history')
  await button('Chat').tap()
  assert.equal(await switcher.textContent(),'Chat')
  await switcher.tap()
  await button('Search chats').tap()
  const search = page.getByRole('dialog',{name:'Search Space'})
  assert.equal(await search.getByRole('button',{name:'Chats'}).getAttribute('aria-pressed'),'true')
  await button('Close search').tap()
  await button('Archived').tap()
  await page.getByRole('article',{name:'You'}).getByText('When?').waitFor()
  assert.equal(await switcher.textContent(),'Archived')
  await switcher.tap()
  await button('New chat').tap()
  assert.equal(await switcher.textContent(),'Chat')
  await button('Hide Chat').tap()
  await button('Chat').waitFor()
})
