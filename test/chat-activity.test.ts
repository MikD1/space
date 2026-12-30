import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { Turn } from '../server/driver.ts'
import { writeTranscript } from '../shared/search.ts'
import { windowTest } from './browser.ts'
import { connectFixture } from './fixture.ts'

test('Narrow Chat previews only the latest update and folds activity as the answer streams', async t => {
  const started = Promise.withResolvers<Turn>()
  const finish = Promise.withResolvers<void>()
  const {page,button} = await windowTest(t,{},{viewport:{width:375,height:680}},{
    connect:connectFixture,
    run(turn) {
      turn.signal.addEventListener('abort',() => finish.resolve())
      started.resolve(turn)
      return finish.promise
    }
  })
  const chat = page.getByRole('complementary',{name:'Chat'})
  const prompt = 'Pick ten cities'
  await button('Chat').click()
  await button('Connect Codex').click()
  await chat.getByLabel('Message Codex').fill(prompt)
  await button('Send').click()
  await button('Stop Codex').waitFor()
  const {delta,progress} = await started.promise
  progress('Searching notes')
  const first = 'I found a Kyoto guide.'
  const latest = 'I could not verify current rankings. ' + 'I compared walking routes and museums. '.repeat(5).trim()
  const preview = chat.locator('.activity-preview')
  const toggle = chat.locator('.activity summary')
  delta(first,{id:'one',phase:'commentary'})
  await preview.filter({hasText:first}).waitFor()
  assert.match(await toggle.innerText(),/Searching notes/)
  delta(latest,{id:'two',phase:'commentary'})
  await preview.filter({hasText:latest}).waitFor()
  assert.equal(await chat.getByText(first).isVisible(),false)
  assert.ok(await preview.evaluate(el =>
    el.scrollHeight > el.clientHeight && el.clientHeight <= 3 * parseFloat(getComputedStyle(el).lineHeight) + 1))
  assert.equal(await chat.evaluate(el => el.scrollWidth <= el.clientWidth),true)
  await toggle.press('Enter')
  await chat.getByText(first,{exact:true}).waitFor()
  assert.equal(await preview.isVisible(),false)
  assert.ok(await chat.getByText(latest,{exact:true}).filter({visible:true}).isVisible())
  await toggle.press('Space')
  await preview.waitFor()
  await toggle.press('Enter')

  const answer = {id:'answer',phase:'final_answer'} as const
  delta('My picks',answer)
  await chat.getByText('My picks',{exact:true}).waitFor()
  assert.match(await toggle.innerText(),/Activity · 2 updates/)
  assert.equal(await preview.isVisible(),false)
  assert.equal(await chat.getByText(first).isVisible(),false)
  assert.ok(await button('Stop Codex').isVisible())
  delta(' include Kyoto.',answer)
  const reply = 'My picks include Kyoto.'
  await chat.getByText(reply,{exact:true}).waitFor()
  await toggle.click()
  await chat.getByRole('heading',{name:'Answer'}).waitFor()

  // The job can finish before the browser receives the committed messages.
  const release = Promise.withResolvers<void>()
  await page.route('**/api',async route => {
    const {action,args} = route.request().postDataJSON()
    if (action === 'agent' && args.action === 'chat') await release.promise
    await route.fallback()
  })
  finish.resolve()
  try {
    await button('Stop Codex').waitFor({state:'hidden'})
    assert.ok(await chat.getByText(reply,{exact:true}).isVisible())
    assert.ok(await chat.getByRole('heading',{name:'Answer'}).isVisible())
  } finally { release.resolve() }
  await chat.getByRole('article',{name:'Codex'}).getByText(reply,{exact:true}).waitFor()
  await button('Chat history').click()
  await button(prompt).getByText(reply).waitFor()
  await button(prompt).click()
  await chat.getByText(reply,{exact:true}).waitFor()
  assert.equal(await chat.getByText(first).isVisible(),false)
  assert.equal(await chat.getByRole('heading',{name:'Answer'}).count(),0)
})

test('Chat search and message links reveal an update in a folded activity group', async t => {
  const {page,button,file} = await windowTest(t,{
    'Plan.md':'[Source](space:chat/trip/check)',
    '.space/chats/quick.md':writeTranscript({id:'quick',title:'Quick reply',messages:[
      {id:'where',role:'user',text:'Where is my guide?'},
      {id:'answer',role:'assistant',phase:'final_answer',text:'In Trips.'}
    ]}),
    '.space/chats/trip.md':writeTranscript({id:'trip',title:'Trip',messages:[
      {id:'prompt',role:'user',assignment:'guide',text:'Choose a destination.'},
      {id:'check',role:'assistant',assignment:'guide',phase:'commentary',text:'Checking museums.'},
      {id:'result',role:'assistant',assignment:'guide',phase:'final_answer',text:'Visit Kyoto.'}
    ]})
  })
  const chat = page.getByRole('complementary',{name:'Chat'})
  const selected = chat.locator('article[aria-current=true]')
  await button('Chat').click()
  await button('Chat history').click()
  await button('Quick reply').click()
  await chat.getByText('In Trips.').waitFor()
  assert.equal(await chat.locator('.activity').count(),0)
  assert.equal(await chat.getByRole('heading',{name:'Answer'}).count(),0)
  await file('Plan').click()
  await page.getByRole('link',{name:'Source'}).click()
  await selected.getByText('Checking museums.').waitFor()
  await chat.locator('.activity summary').click()
  await selected.waitFor({state:'hidden'})
  await button('Search Space').click()
  await button('Chats').click()
  await page.getByRole('combobox',{name:'Search Space'}).fill('museums')
  await page.getByRole('group',{name:'Chats'}).getByRole('option').click()
  await selected.locator('mark').waitFor()
  assert.equal(await selected.locator('mark').innerText(),'museums')
})

test('Chat keeps questions, unclassified text, partial answers and edits outside activity on Stop', async t => {
  const question = 'What should I name the file?'
  const ready = Promise.withResolvers<void>()
  const {page,button} = await windowTest(t,{},{},{
    connect:connectFixture,
    async run({call,delta,signal}) {
      delta('I found your travel notes.',{id:'one',phase:'commentary'})
      const path = await call({action:'ask',args:{question}})
      delta('I will save your guide.',{id:'two',phase:'commentary'})
      await call({action:'save',op:'save',requested:true,args:{path,base:'absent',text:'Kyoto'}})
      const stopped = once(signal,'abort')
      await Promise.race([ready.promise,stopped])
      delta('The list is unranked.',{id:'unclassified'})
      delta('I saved the guide.',{id:'reply',phase:'partial_answer'})
      await stopped
    }
  })
  const chat = page.getByRole('complementary',{name:'Chat'})
  await button('Chat').click()
  await button('Connect Codex').click()
  await chat.getByLabel('Message Codex').fill('Write a city guide')
  await button('Send').click()
  await chat.getByText(question).waitFor()
  await chat.getByLabel('Your answer').fill('Guide.md')
  await button('Answer').click()
  const change = chat.getByRole('region',{name:'Codex changes'}).getByRole('button',{name:/Guide.md/})
  await change.press('Enter')
  await chat.getByText('+ Kyoto').waitFor()
  ready.resolve()
  await chat.getByText('I saved the guide.',{exact:true}).waitFor()
  assert.equal(await change.getAttribute('aria-expanded'),'true')
  assert.ok(await change.evaluate(el => el === document.activeElement))
  await button('Stop Codex').click()
  await button('Retry').waitFor()
  await chat.getByText('I saved the guide.',{exact:true}).waitFor()
  assert.ok(await chat.getByText('The list is unranked.',{exact:true}).isVisible())
  assert.ok(await chat.getByText(question).isVisible())
  assert.ok(await chat.getByRole('article',{name:'You'}).getByText('Guide.md').isVisible())
  assert.ok(await chat.getByRole('region',{name:'Codex changes'}).isVisible())
  assert.equal(await chat.getByText('Activity · 1 update').count(),2)
})
