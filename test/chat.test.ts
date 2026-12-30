import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openChangeHistory, windowTest } from './browser.ts'
import type { Context, AgentRequest } from '../shared/agent.ts'
import type { Turn } from '../server/driver.ts'
import type { WindowState } from '../shared/api.ts'
import { writeTranscript } from '../shared/search.ts'
import { connectFixture } from './fixture.ts'

test('Chat sends only explicit context, remembers drafts and follows Markdown citations', async t => {
  const calls:Context[] = []
  let connected = 0
  const {page,button,file,tab,put,service} = await windowTest(t,{
    'Plan.md':'# Plan\n\nConsider the train.','Guide.md':'# Guide\n\n## Rail\n\nThe night train.',
    'A/Kyoto.md':'First city','B/Kyoto.md':'Second city'
  },{timezoneId:'Asia/Tokyo',permissions:['clipboard-read','clipboard-write']},{
    async connect() { connected++; return connectFixture() },
    async run({completed,prompt,call}) {
      calls.push(JSON.parse(prompt).context)
      const state = await call({action:'inspect',args:{}}) as WindowState
      await call({action:'command',args:{action:'open',revision:state.revision,args:{path:'Guide.md',newTab:true}}})
      completed('Take the [train](Guide.md#Rail) from [[B/Kyoto]].',{id:'answer'})
    }
  })
  const chat = page.getByRole('complementary',{name:'Chat'})
  const input = chat.getByRole('textbox',{name:'Message Codex'})
  await file('Plan').click()
  await page.getByText('Consider the train.').evaluate(el => {
    window.getSelection()!.setBaseAndExtent(el.firstChild!,9,el.firstChild!,18)
  })
  await button('Chat').click()
  await chat.getByText('the train',{exact:true}).waitFor()
  await chat.getByText(/model receives/).waitFor()
  assert.equal(connected,0)
  await button('Connect Codex').click()
  await button('Pin current note').click()
  await button('Edit Markdown').click()
  await input.fill('Visit @Ky')
  await chat.getByRole('option',{name:'B/Kyoto'}).click()
  assert.equal(await input.inputValue(),'Visit @B/Kyoto ')
  await input.press('Enter')
  await chat.getByRole('link',{name:'train'}).waitFor()
  assert.equal(connected,1)
  assert.equal(calls.length,1)
  assert.equal(calls[0].quote?.text,'the train')
  assert.equal(calls[0].timezone,'Asia/Tokyo')
  assert.equal(calls[0].pin,'Plan.md')
  assert.deepEqual(calls[0].mentions,['B/Kyoto.md'])
  await tab('Guide').waitFor()
  assert.equal(await tab('Plan').getAttribute('aria-selected'),'true')
  await button('Read note').waitFor()
  await chat.locator('summary').click()
  await chat.getByText('the train',{exact:true}).waitFor()
  await input.fill('Unsaved words')
  await button('New chat').click()
  assert.equal(await input.inputValue(),'')
  await button('Chat history').click()
  await chat.getByRole('button',{name:'Visit @B/Kyoto'}).click()
  assert.equal(await input.inputValue(),'Unsaved words')
  await chat.getByRole('link',{name:'train'}).click()
  await page.waitForFunction(() => window.getSelection()?.toString() === 'Rail')
  await chat.getByRole('button',{name:'Copy message link'}).last().click()
  await chat.getByRole('button',{name:'Copied'}).waitFor()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  assert.match(link,/^\[Chat message\]\(space:chat\/[a-z\d-]+\/[a-z\d-]+\)$/)
  put('Decision.md',link)
  service.workspace.poll()
  await page.reload()
  await file('Decision').click()
  await page.getByRole('link',{name:'Chat message'}).click()
  await chat.locator('[aria-current=true]').getByRole('link',{name:'Kyoto'}).waitFor()
  await chat.getByRole('button',{name:'Plan'}).click()
  await page.getByRole('heading',{name:'Plan'}).waitFor()
  assert.equal(calls.length,1)
})

test('a blank tab supplies no document, selection or pin to a new conversation', async t => {
  const calls:Context[] = []
  const {page,button,tab,file} = await windowTest(t,{'Plan.md':'Train tickets'},{},{
    connect:connectFixture,
    async run({completed,prompt}) {
      calls.push(JSON.parse(prompt).context)
      completed('Ready.',{id:'answer'})
    }
  })
  await file('Plan').click()
  await page.getByText('Train tickets').evaluate(el => window.getSelection()!.selectAllChildren(el))
  await button('New tab').click()
  await tab('New tab').waitFor()
  await button('Chat').click()
  await button('Connect Codex').click()
  await page.getByLabel('Message Codex').fill('What can you do?')
  assert.equal(await button('Pin current note').count(),0)
  await button('Send').click()
  await page.getByText('Ready.',{exact:true}).waitFor()
  assert.equal(calls.length,1)
  for (const key of ['path','quote','pin','selection','settings','filters']) assert.ok(!(key in calls[0]),key)
})

test('Message search and Results work without connecting, even in a narrow window', async t => {
  const {page,button} = await windowTest(t,{
    '.space/chats/draft.md':writeTranscript({id:'draft',title:'Trip plan',messages:[
      {role:'user',id:'one',text:'Consider Kyoto?'},{role:'assistant',id:'two',text:'Kyoto by train.'}
    ]})
  },{viewport:{width:375,height:660}},{
    async connect() { throw Error('CLI missing. Install Codex.') },
    async run() { assert.fail() }
  })
  await button('Search Space').click()
  await button('Chats').click()
  const search = page.getByRole('combobox',{name:'Search Space'})
  await search.fill('ky')
  const rows = page.getByRole('group',{name:'Chats'}).getByRole('option')
  await rows.last().click()
  const chat = page.getByRole('complementary',{name:'Chat'})
  const match = chat.locator('mark')
  await match.waitFor()
  assert.equal(await match.innerText(),'Ky')
  assert.equal(await chat.evaluate(el => el.scrollWidth <= el.clientWidth),true)
  await button('Next match').click()
  await chat.getByText('1 of 2').waitFor()
  await button('Results').click()
  await rows.nth(1).waitFor()
  assert.equal(await search.inputValue(),'ky')
  assert.equal(await rows.nth(1).getAttribute('aria-selected'),'true')
  assert.equal(await button('Chats').getAttribute('aria-pressed'),'true')
  await search.press('Escape')
  await button('Connect Codex').click()
  await chat.getByText('CLI missing. Install Codex.').waitFor()
  await page.keyboard.press('Escape')
  await button('Chat').waitFor()
})

test('Connect and ask, clarify across reload, stream above local results and undo an overlay action', async t => {
  let starts = 0
  const gate = Promise.withResolvers<void>()
  const {page,file,button,root,service} = await windowTest(t,{'Inbox.md':'Local train'}, {},{
    async connect() { starts++; return connectFixture() },
    async run({delta,completed,call}) {
      delta('Checking…',{id:'progress'})
      const answer = await call({action:'ask',args:{question:'Which train?'}})
      await gate.promise
      await call({action:'save',args:{path:'Ticket.md',text:String(answer),base:'absent'},op:'ticket'})
      completed(' Ticket ready.',{id:'answer'})
    }
  })
  t.after(() => gate.resolve())
  const requests:AgentRequest[] = []
  page.on('request',req => {
    if (req.url().endsWith('/api') && req.postDataJSON().action === 'agent') requests.push(req.postDataJSON().args)
  })
  await file('Inbox').click()
  await page.getByText('Local train').evaluate(el =>
    window.getSelection()!.setBaseAndExtent(el.firstChild!,0,el.firstChild!,5))
  await button('Search Space').click()
  await button('Remove quotation').click()
  const input = page.getByRole('combobox',{name:'Search Space'})
  await input.fill('train')
  await page.getByRole('option',{name:/Inbox/}).waitFor()
  await input.press('Enter')
  const overlay = page.getByRole('dialog',{name:'Search Space'})
  await overlay.getByText(/model receives/).waitFor()
  assert.equal(starts,0)
  await button('Connect and ask').click()
  await overlay.getByText('Checking…').waitFor()
  await overlay.getByText('Which train?').waitFor()
  await page.getByRole('option',{name:/Inbox/}).waitFor()
  const send = requests.find(r => r.action === 'send')
  assert.ok(send && !send.conversation && !send.context.quote)
  await page.reload()
  await button('Search Space').getByTitle('Needs your input').waitFor()
  await button('Search Space').click()
  await overlay.getByRole('textbox',{name:'Your answer'}).fill('Night train')
  await button('Answer').click()
  gate.resolve()
  await overlay.getByText(/Ticket ready/).waitFor()
  await button('Close search').click()
  await file('Ticket').waitFor()
  assert.equal(starts,1)
  assert.equal(existsSync(join(root,'.space/chats')),false)
  assert.deepEqual((await service.index.execute('search',{query:'Ticket',scope:'chats'})).items,[])
  const receipt = page.locator('.receipt')
  await receipt.getByText('+ Night train').waitFor()
  await receipt.getByRole('button',{name:'Undo'}).click()
  await button('Delete').click()
  await file('Ticket').waitFor({state:'detached'})
  await receipt.getByRole('button',{name:'Redo'}).click()
  await file('Ticket').waitFor()
})

test('Search Space deletes a folder immediately and Change history restores its contents after reload', async t => {
  const image = Buffer.from([0,255,42])
  const {page,button,file,read,root} = await windowTest(t,{
    'Archive/Notes.md':'Saved text','Archive/Photos/scan.bin':image
  },{},{
    connect:connectFixture,
    async run({call,completed}) {
      await call({action:'delete',op:'archive',requested:true,args:{path:'Archive',base:'dir'}})
      completed('Removed the archive.',{id:'answer'})
    }
  })
  await file('Archive').waitFor()
  await button('Search Space').click()
  const input = page.getByRole('combobox',{name:'Search Space'})
  await input.fill('Delete the Archive folder')
  await input.press('Enter')
  await button('Connect and ask').click()
  await page.getByRole('dialog',{name:'Search Space'}).getByText('Removed the archive.').waitFor()
  await button('Close search').click()
  await file('Archive').waitFor({state:'detached'})
  assert.equal(existsSync(join(root,'Archive')),false)
  await button('Dismiss changes').click()
  await page.reload()
  await openChangeHistory(page)
  const history = page.locator('.history')
  await history.getByRole('button',{name:/Codex · 1 change/}).click()
  await history.getByRole('button',{name:/Archive.*delete · Codex/}).click()
  await history.getByText('− Saved text').waitFor()
  await history.getByRole('button',{name:'Undo',exact:true}).click()
  await file('Archive').waitFor()
  assert.equal(read('Archive/Notes.md'),'Saved text')
  assert.deepEqual(readFileSync(join(root,'Archive/Photos/scan.bin')),image)
})

test('Hidden Chat deletes immediately and keeps activity and group undo across reload', async t => {
  const gate = Promise.withResolvers<void>()
  const {page,button,file,read} = await windowTest(t,{'Old.md':'Old'}, {},{
    connect:connectFixture,
    async run({call,delta,signal}:Turn) {
      await Promise.race([gate.promise,new Promise(resolve => signal.addEventListener('abort',resolve))])
      for (const name of ['One','Two','Three']) await call({
        action:'save',op:name,requested:true,args:{path:name+'.md',text:name,base:'absent'}
      })
      const {rev} = await call({action:'read',args:{path:'Old.md'}}) as {rev:string}
      delta('Checking the old copy.',{id:'check',phase:'commentary'})
      await call({action:'delete',op:'old',args:{path:'Old.md',base:rev}})
      delta('Checking the remaining notes.',{id:'verify',phase:'commentary'})
      delta('Removed the old copy.',{id:'summary',phase:'final_answer'})
    }
  })
  const chat = page.getByRole('complementary',{name:'Chat'})
  await button('Chat').click()
  await button('Connect Codex').click()
  await chat.getByRole('textbox').fill('Organize')
  await button('Send').click()
  await button('Stop Codex').waitFor()
  await button('Hide Chat').click()
  gate.resolve()
  await page.locator('.receipt').getByText('4 changes').waitFor()
  await file('Old').waitFor({state:'detached'})
  await button('Open in Chat').click()
  await chat.getByText('Removed the old copy.').waitFor()
  await chat.getByText('Activity · 2 updates',{exact:true}).waitFor()
  assert.equal(await button('Delete').count(),0)
  await chat.getByText('4 changes').waitFor()
  const card = chat.getByRole('region',{name:'Codex changes'})
  await card.getByRole('button',{name:'Undo',exact:true}).last().click()
  await button('Delete').click()
  await button('Undo all').click()
  for (const name of ['Three','Two']) {
    await page.getByText('Delete '+name+'.md?').waitFor()
    await button('Delete').click()
  }
  await button('Redo 3').waitFor()
  assert.equal(read('Old.md'),'Old')
  await page.reload()
  await chat.waitFor()
  await button('Chat history').click()
  await button('Organize').click()
  await chat.getByText('Activity · 2 updates',{exact:true}).waitFor()
  await button('Redo 3').click()
  await button('Delete').click()
  await file('Old').waitFor({state:'detached'})
  await file('Two').waitFor()
  assert.equal(await file('One').count(),0)
})

test('Send captures live task filters, survives a lost reply and retries a stopped question once', async t => {
  const calls:Context[] = []
  const {page,button,service} = await windowTest(t,{'Projects/Kitchen.md':'- [ ] Choose tile'}, {},{
    connect:connectFixture,
    async run({call,completed,prompt}) {
      calls.push(JSON.parse(prompt).context)
      if (calls.length === 1) await call({action:'ask',args:{question:'Include finished items?'}})
      else completed('Resumed.',{id:'answer'})
    }
  })
  await button('Search Space').click()
  await button('Views').click()
  await page.getByRole('option',{name:'Tasks',exact:true}).click()
  await button('Chat').click()
  await button('Connect Codex').click()
  const chat = page.getByRole('complementary',{name:'Chat'})
  const input = chat.getByRole('textbox',{name:'Message Codex'})
  await input.fill('Which items are on this list?')
  const tasks = page.frameLocator('iframe')
  await tasks.getByRole('combobox',{name:'Due date'}).selectOption('Any date')
  await tasks.getByRole('combobox',{name:'Source'}).selectOption('Projects')
  await tasks.getByRole('button',{name:'Choose tile',exact:true}).waitFor()
  let drops = 0
  await page.route('**/api', async route => {
    const {action,args} = route.request().postDataJSON()
    if (action !== 'agent' || args.action !== 'send') return route.fallback()
    const result = await route.fetch()
    assert.ok(result.ok())
    drops++
    await route.abort()
  })
  await input.press('Enter')
  await chat.getByRole('textbox',{name:'Your answer'}).waitFor()
  await button('Stop Codex').click()
  await button('Retry').click()
  await chat.getByText('Resumed.').waitFor()
  assert.equal(await input.inputValue(),'')
  assert.equal(drops,1)
  assert.equal(calls.length,2)
  assert.equal(calls[0].path,':view:tasks')
  assert.deepEqual(calls[0].filters,{folder:'Projects',date:'Any date',status:'Open',group:'Note'})
  await input.fill('Continue with these tasks')
  await button('New chat').click()
  assert.equal(await input.inputValue(),'')
  await button('Chat history').click()
  await chat.getByRole('button',{name:/Which items/}).click()
  assert.equal(await input.inputValue(),'Continue with these tasks')
  assert.equal(service.workspace.history.rows().length,0)
  assert.equal(calls.length,2)
})
