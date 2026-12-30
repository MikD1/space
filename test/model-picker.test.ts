import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import type { AgentModel, ModelChoice } from '../shared/models.ts'
import { writeTranscript } from '../shared/search.ts'
import { windowTest } from './browser.ts'

const models:AgentModel[] = [
  {model:'first',displayName:'First model',isDefault:true,defaultEffort:'medium',efforts:['medium','high']},
  {model:'fast',displayName:'Fast model',isDefault:false,defaultEffort:'low',efforts:['low','medium']},
  {model:'long',displayName:'Long model name for an especially narrow panel',isDefault:false,
    defaultEffort:'xhigh',efforts:['high','xhigh']}
]

test('Settings separates mode defaults, Chat saves a draft choice and reset follows changes', async t => {
  const calls:ModelChoice[] = []
  let connected = 0
  const {page,button,root,file} = await windowTest(t,{'Plan.md':'Friday'}, {},{
    async connect() { connected++; return models },
    async run({codex,completed}) { calls.push(codex); completed('Reply '+calls.length,{id:'answer'}) }
  })
  const settings = page.getByRole('dialog',{name:'Settings'})
  const chat = settings.getByRole('group',{name:'Chat'})
  const search = settings.getByRole('group',{name:'Search Space'})
  const panel = page.getByRole('dialog',{name:'This chat'})
  const input = page.getByLabel('Message Codex')
  const gear = button('Settings')
  const trigger = page.getByRole('button',{name:/Model and reasoning/})
  await file('Plan').click()
  await gear.press('Enter')
  await settings.getByRole('checkbox',{name:'Show .space folder'}).check()
  assert.equal(connected,0)
  assert.ok(await chat.getByLabel('Model').isDisabled())
  await page.keyboard.press('Escape')
  await page.locator('[aria-label=Settings]:focus').waitFor()
  await file('.space').waitFor()
  await gear.click()
  await settings.getByRole('button',{name:'Connect Codex'}).click()
  await chat.getByLabel('Reasoning').selectOption('high')
  await chat.getByText('Use Codex defaults').waitFor()
  await search.getByLabel('Model').selectOption('fast')
  await search.getByText('Use Codex defaults').waitFor()
  assert.equal(await search.getByLabel('Reasoning').inputValue(),'low')
  assert.deepEqual(await search.getByLabel('Reasoning').locator('option').allTextContents(),['Low','Medium'])
  await page.keyboard.press('Escape')
  assert.equal(connected,1)
  assert.equal(calls.length,0)
  await button('Chat').click()
  await input.fill('My draft')
  await button('Model and reasoning · First model · High').press('Enter')
  await panel.waitFor()
  const box = (await panel.boundingBox())!
  assert.ok(box.y + box.height <= (await input.boundingBox())!.y)
  await panel.getByLabel('Reasoning').selectOption('medium')
  await panel.getByText('Use Chat defaults').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.chat-model:focus').waitFor()
  assert.equal(await input.inputValue(),'My draft')
  assert.equal(existsSync(join(root,'.space/chats')),false)
  await button('New chat').click()
  await button('Model and reasoning · First model · High').waitFor()
  await input.fill('Inherited')
  await input.press('Enter')
  await page.getByText('Reply 1').waitFor()
  await button('Chat history').click()
  await button('Draft · My draft').click()
  await button('Model and reasoning · First model · Medium').waitFor()
  await input.press('Enter')
  await page.getByText('Reply 2').waitFor()
  await page.reload()
  await button('Hide Chat').waitFor()
  await button('Chat history').click()
  await button('My draft').click()
  await button('Model and reasoning · First model · Medium').waitFor()
  await gear.click()
  await chat.getByLabel('Model').selectOption('fast')
  await chat.getByLabel('Reasoning').locator('option[value=low]:checked').waitFor({state:'attached'})
  await page.keyboard.press('Escape')
  await button('Model and reasoning · First model · Medium').click()
  await panel.getByText('Use Chat defaults').click()
  await panel.getByText('Using Chat defaults').waitFor()
  await page.keyboard.press('Escape')
  await button('Model and reasoning · Fast model · Low').waitFor()
  await gear.click()
  await chat.getByLabel('Model').selectOption('first')
  await chat.getByLabel('Reasoning').locator('option[value=medium]:checked').waitFor({state:'attached'})
  await page.keyboard.press('Escape')
  await button('Model and reasoning · First model · Medium').waitFor()
  await button('Chat history').click()
  await button('Inherited').click()
  await button('Model and reasoning · First model · Medium').waitFor()
  await button('Search Space').click()
  const overlay = page.getByRole('dialog',{name:'Search Space'})
  const query = overlay.getByRole('combobox')
  await query.fill('One off')
  await query.press('Enter')
  await overlay.getByText('Reply 3').waitFor()
  assert.equal(await overlay.locator('select').count(),0)
  await page.keyboard.press('Escape')
  await trigger.waitFor()
  assert.deepEqual(calls,[
    {model:'first',effort:'high'}, {model:'first',effort:'medium'}, {model:'fast',effort:'low'}
  ])
})

test('Unavailable choices preserve the text and narrow pickers close before the side panel', async t => {
  const old = {model:'former',effort:'medium'}
  const calls:ModelChoice[] = []
  const requests:string[] = []
  let promptText = ''
  const {page,button} = await windowTest(t,{
    'Plan.md':'Friday departure',
    '.space/settings.json':JSON.stringify({codex:{overlay:old}}),
    '.space/chats/old.md':writeTranscript({id:'old',title:'Trip',codex:old,messages:[
      {role:'user',text:'When?',id:'one'}
    ]})
  },{viewport:{width:320,height:470}},{
    async connect() { return models },
    async run({codex,completed,prompt}) {
      calls.push(codex)
      if (calls.length === 1) { promptText = prompt; completed('Found the plan.',{id:'answer'}); return }
      if (calls.length === 2) throw Error('Try a different model.')
      completed('Ready',{id:'answer'})
    }
  })
  page.on('request',req => {
    if (req.url().endsWith('/api') && req.postDataJSON().args?.action === 'send')
      requests.push(req.postDataJSON().args.id)
  })
  await button('Show Files').click()
  await button('Plan').click()
  await page.getByText('Friday departure').evaluate(el =>
    window.getSelection()!.setBaseAndExtent(el.firstChild!,0,el.firstChild!,6))
  await button('Search Space').click()
  const query = page.getByRole('combobox',{name:'Search Space'})
  await query.fill('Lookup @Pl')
  await page.getByRole('option',{name:'Plan',exact:true}).click()
  await query.press('Enter')
  await button('Connect and ask').click()
  await page.getByRole('alert').filter({hasText:/unavailable/i}).waitFor()
  assert.equal(await query.inputValue(),'Lookup @Plan ')
  assert.equal(calls.length,0)
  await page.keyboard.press('Escape')
  await button('Show Files').click()
  await button('Settings').click()
  const settings = page.getByRole('dialog',{name:'Settings'})
  const search = settings.getByRole('group',{name:'Search Space'})
  await search.getByText('Model unavailable. Choose a replacement.').waitFor()
  await search.getByLabel('Model').selectOption('fast')
  await search.getByLabel('Reasoning').locator('option[value=low]:checked').waitFor({state:'attached'})
  assert.ok(await settings.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().top >= 0))
  await page.keyboard.press('Escape')
  await button('Hide Files').click()
  await page.getByText('Friday departure').evaluate(el =>
    window.getSelection()!.setBaseAndExtent(el.firstChild!,7,el.firstChild!,16))
  await button('Search Space').click()
  assert.equal(await query.inputValue(),'Lookup @Plan ')
  await query.press('Enter')
  await page.getByText('Found the plan.').waitFor()
  const context = JSON.parse(promptText.split('\n').at(-1)!).context
  assert.equal(context.quote.text,'Friday')
  assert.deepEqual(context.mentions,['Plan.md'])
  assert.equal(requests.length,2)
  assert.equal(requests[0],requests[1])
  await page.keyboard.press('Escape')
  await button('Search Space').click()
  assert.equal(await query.inputValue(),'')
  await page.keyboard.press('Escape')
  await button('Chat').click()
  await button('Chat history').click()
  await button('Trip').click()
  const input = page.getByLabel('Message Codex')
  await input.fill('Keep this text')
  await button('Model and reasoning · former · Medium · Unavailable').click()
  const picker = page.getByRole('dialog',{name:'This chat'})
  await picker.getByRole('combobox',{name:'Model',exact:true}).selectOption('long')
  await picker.getByLabel('Reasoning').locator('option[value=xhigh]:checked').waitFor({state:'attached'})
  await page.keyboard.press('Escape')
  await page.locator('.chat-model:focus').waitFor()
  assert.ok(await page.locator('.composer').evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.equal(await input.inputValue(),'Keep this text')
  await input.press('Enter')
  await button('Retry').waitFor()
  await page.locator('.chat-model').click()
  await picker.getByText('Use Chat defaults').click()
  await picker.getByText('Using Chat defaults').waitFor()
  await page.keyboard.press('Escape')
  await button('Retry').click()
  await page.getByText('Ready').waitFor()
  assert.deepEqual(calls,[{model:'fast',effort:'low'},{model:'long',effort:'xhigh'},{model:'first',effort:'medium'}])
})

test('Search Space can retry its last failed model request after reloading or dismiss it', async t => {
  const calls:ModelChoice[] = []
  const {page,button} = await windowTest(t,{}, {}, {
    async connect() { return models },
    async run({codex,completed}) {
      calls.push(codex)
      if (calls.length !== 2) throw Error('Model unavailable. Choose a replacement.')
      completed('Completed.',{id:'answer'})
    }
  })
  const query = page.getByRole('combobox',{name:'Search Space'})
  const overlay = page.getByRole('dialog',{name:'Search Space'})
  await button('Search Space').click()
  await query.fill('Find the dates')
  await query.press('Enter')
  await button('Connect and ask').click()
  await overlay.getByText('Model unavailable. Choose a replacement.').waitFor()
  await query.fill('local search')
  await page.reload()
  await button('Settings').click()
  const scope = page.getByRole('group',{name:'Search Space'})
  await scope.getByLabel('Model').selectOption('fast')
  await scope.getByText('Use Codex defaults').waitFor()
  await page.keyboard.press('Escape')
  await button('Search Space').click()
  await button('Retry').click()
  await overlay.getByText('Completed.').waitFor()
  assert.deepEqual(calls,[{model:'first',effort:'medium'},{model:'fast',effort:'low'}])
  await query.fill('Another request')
  await query.press('Enter')
  await overlay.getByRole('button',{name:'Dismiss'}).click()
  await page.reload()
  await button('Search Space').click()
  await query.waitFor()
  assert.equal(await overlay.getByRole('button',{name:'Retry'}).count(),0)
})
