import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { start } from '../server/http.ts'
import { rev } from '../server/store.ts'
import type { AgentState } from '../shared/agent.ts'
import { fixture } from './fixture.ts'
import { windowTest } from './browser.ts'
import { helpers } from './control.ts'

test('App Server messages retain boundaries and phases from the stream through publication',async t => {
  const root = mkdtempSync(join(tmpdir(),'space-messages-'))
  const delta = (itemId:string,delta:string) => ({notify:'item/agentMessage/delta',params:{itemId,delta}})
  const item = (event:'started'|'completed',id:string,text:string,phase?:string) =>
    ({notify:'item/'+event,params:{item:{type:'agentMessage',id,text,phase}}})
  const driver = fixture([
    item('started','first','','commentary'),
    delta('first','Checking '),delta('first','Trips.'),
    item('completed','first','Checking Trips.','commentary'),
    {notify:'item/completed',params:{item:{id:'internal',type:'reasoning',summary:['PRIVATE']}}},
    item('started','second',''),delta('second','Draft'),
    item('completed','second','Ranking unavailable.','commentary'),
    item('completed','third','Ten cities.','partial_answer'),
    item('completed','fourth','Unclassified text.'),
    item('started','last','','final_answer'),delta('last','Guide '),delta('last','saved.'),
    item('completed','last','Guide saved.','final_answer')
  ])
  const app = await start(root,0,driver)
  t.after(async () => {await app.close(); rmSync(root,{recursive:true,force:true})})
  const {send,job,chat,agent} = helpers(app,()=>'session')
  await send('trip','cities')
  await t.waitFor(async () => assert.equal((await job('trip')).status,'done'))
  const {messages} = await chat('cities')
  assert.deepEqual(messages.slice(1).map(m => [m.phase,m.text]),[
    ['commentary','Checking Trips.'],['commentary','Ranking unavailable.'],
    ['partial_answer','Ten cities.'],[undefined,'Unclassified text.'],['final_answer','Guide saved.']
  ])
  assert.equal((await agent({action:'status'})).chats[0].preview,'Guide saved.')
})

test('two entry points reach the isolated App Server fixture and private MCP, only Chat persists messages',async t => {
  const hidden = 'This question stays outside chat'
  let starts = 0
  const driver = fixture(turn => {
    starts++
    if (turn.prompt.includes(hidden)) return [
      {action:'actions',args:{},expect:'document'},
      {action:'read',args:{path:'Plan.md'},expect:'Kyoto'},
      {delta:'One-time '},{wait:120},{delta:'answer.'}
    ]
    return [
      {action:'files',args:{inventory:true,folder:'Old'},expect:'Chat.json'},
      {script:'cat Old/Chat.json',expect:'October'},
      {action:'ask',args:{question:'Include the train?'},expect:'Yes'},
      {action:'create',args:{path:'Trips/Kyoto.md',from:{text:'# Kyoto\n\nTrain in October. See [[Plan]].\n'}},
        op:'create',requested:true,expect:'Kyoto.md'},
      {delta:'Saved '},{wait:120},{delta:'[[Trips/Kyoto]].'}
    ]
  })
  const {root,service,page,browser,button,file,read,restart} = await windowTest(t,{
    'Plan.md':'# Plan\n\nKyoto','Old/Chat.json':'[{"text":"October"}]'
  },{},driver)
  const replies:Promise<string>[] = []
  page.on('response',response => {
    if (response.url().endsWith('/api')) replies.push(response.text().catch(()=>''))
  })
  await file('Plan').click()
  await button('Search Space').click()
  const input = page.getByRole('combobox',{name:'Search Space'})
  await input.fill(hidden)
  await input.press('Enter')
  await button('Connect and ask').waitFor()
  assert.equal(starts,0)
  await button('Connect and ask').click()
  await page.getByText('One-time answer.',{exact:true}).waitFor()
  assert.equal(existsSync(join(root,'.space/chats')),false)
  assert.equal(service.workspace.history.rows().length,0)
  await button('Close search').click()
  await button('Chat').click()
  await page.getByLabel('Message Codex').fill('Write up the itinerary')
  await button('Send').click()
  await page.getByLabel('Your answer').fill('Yes')
  await button('Answer').click()
  await page.getByText(/Saved Kyoto|Saved Trips\/Kyoto/).first().waitFor()
  await page.getByLabel('Codex changes').getByRole('button',{name:'Undo'}).waitFor()
  assert.equal(starts,2)
  assert.match(read('Trips/Kyoto.md'),/October/)
  assert.equal(read('Old/Chat.json'),'[{"text":"October"}]')
  const state = await service.execute('independent','agent',{action:'status'}) as AgentState
  assert.equal(state.chats.length,1)
  const transcript = read('.space/chats/'+state.chats[0].id+'.md')
  assert.match(transcript,/Include the train/)
  assert.doesNotMatch(transcript,/SENSITIVE_ACCOUNT_RESPONSE|This question stays outside chat/)
  const git = execFileSync('git',['-C',root,'log','--all','-p'],{encoding:'utf8'})
  assert.doesNotMatch(git,/SENSITIVE_ACCOUNT_RESPONSE|This question stays outside chat|One-time answer/)
  assert.doesNotMatch((await Promise.all(replies)).join(''),/SENSITIVE_ACCOUNT_RESPONSE/)
  await page.close()
  await service.close()
  const next = await restart()
  const fresh = await browser.newPage()
  fresh.setDefaultTimeout(7500)
  await fresh.goto(next.url)
  await fresh.getByRole('button',{name:'Open in Chat'}).click()
  await fresh.getByText('Include the train?',{exact:true}).waitFor()
  await fresh.getByRole('button',{name:'Connect Codex'}).waitFor()
  assert.equal(starts,2)
})

test('an original PDF can answer a follow-up after the app restarts while undo preserves the source',async t => {
  const raw = 'Old draft'
  const {page,browser,service,root,put,read} = await windowTest(t,{'Decision.md':raw}, {},fixture())
  const printer = await browser.newPage()
  await printer.setContent('<p style="page-break-after:always">Route A</p><p>Platform 17</p>')
  const data = await printer.pdf()
  await printer.close()
  put('Route.pdf',data)
  service.workspace.poll()
  await page.close()
  await service.close()
  const doc = {path:'Route.pdf',rev:rev(data)}
  for (const n of [1,2]) {
    const driver = fixture(turn => {
      if (n===2) assert.match(turn.prompt,/First page/)
      return n === 1 ? [
        {action:'document',args:{...doc,page:1},expect:'Route A'},
        {action:'replace',op:'route',args:{path:'Decision.md',rev:rev(Buffer.from(raw)),from:{text:'Route A'}},expect:'Decision.md'},
        {delta:'First page [source](Route.pdf#page=1)'}
      ] : [
        {action:'document',args:{...doc,page:2},expect:'Platform 17'},
        {delta:'Platform 17 [Route p. 2](Route.pdf#page=2)'}
      ]
    })
    const app = await start(root,0,driver)
    try {
      const agent = (action:string,args:object={}) => app.execute('origin','agent',{action,...args}) as Promise<AgentState>
      await agent('connect')
      await agent('send',{id:'part'+n,conversation:'travel',text:n===1?'Save route':'Which platform?',context:{timezone:'UTC'}})
      for (let k=0;k<100 && (await agent('status')).jobs[0].status==='running';k++)
        await new Promise(resolve=>setTimeout(resolve,35))
      const job = (await agent('status')).jobs[0]
      assert.equal(job.status,'done',job.progress)
      assert.equal(read('Decision.md'),'Route A')
      if (n===2) {
        assert.match(read('.space/chats/travel.md'),/Platform 17.*Route.pdf#page=2/)
        await app.execute('user','undo',{id:app.workspace.history.rows()[0].id},'undo-route')
        assert.equal(read('Decision.md'),raw)
        assert.deepEqual(app.workspace.store.read(doc.path),data)
      }
    } finally {await app.close()}
  }
})
