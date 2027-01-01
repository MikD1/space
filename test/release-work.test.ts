import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import type { Locator, Page, Route } from 'playwright'
import { rev } from '../server/store.ts'
import type { AgentState, ChatMessage, Context } from '../shared/agent.ts'
import { readTranscript } from '../shared/search.ts'
import { openChangeHistory } from './browser.ts'
import { fixture, type Step } from './fixture.ts'
import { releaseTest } from './release.ts'

const button = (parent:Page|Locator,name:string) => parent.getByRole('button',{name,exact:true})
const chat = (page:Page) => page.getByRole('complementary',{name:'Chat'})
const card = (page:Page) => chat(page).getByRole('region',{name:'Codex changes'})
const files = (page:Page) => page.getByRole('complementary',{name:'Files'})
const revision = (body:string) => rev(Buffer.from(body))

async function send(page:Page,text:string) {
  await chat(page).getByLabel('Message Codex').fill(text)
  await button(chat(page),'Send').click()
}

const names = ['Pendant','Table','Rug']
const question = 'Keep one shopping list or split by room?'
const rugQuestion = 'Move the rug into Home too?'
const request = 'Organize Inbox and update our plans'
const answer = 'Keep one list'
const update = 'See [[Home/Table]] and [[Home/Rug]].'
const shopping = '- [ ] Order samples'

async function organize(t:TestContext,partial=false) {
  const notes:Record<string,string> = {
    'Guide.md':'Light fitting in [[Inbox/Pendant]].',
    'Home/Plans.md':'# Plans',
    'Shopping.md':'# Shopping',
  }
  const steps:Step[] = [{action:'ask',args:{question},expect:answer}]
  for (const name of names) {
    const path = 'Inbox/'+name+'.md'
    const to = 'Home/'+name+'.md'
    notes[path] = '# '+name+'\n\nCheck measurements.'
    steps.push({action:'move',op:name,requested:true,args:{path,to,rev:revision(notes[path])},expect:to})
    if (partial && name === 'Table') {
      const path = 'Inbox/Duplicate.md'
      notes[path] = 'Original measurements.'
      steps.push({action:'delete',op:'cleanup',requested:true,args:{path,rev:revision(notes[path])},expect:path})
      steps.push({action:'ask',args:{question:rugQuestion}})
    }
  }
  for (const [op,path,line] of [['plans','Home/Plans.md',update],['list','Shopping.md',shopping]]) {
    steps.push({action:'replace',op,requested:true,
      args:{path,rev:revision(notes[path]),from:{text:notes[path]+'\n\n'+line}},expect:path})
  }
  steps.push({delta:'Inbox sorted.'})

  // Hold the first MCP move until the last window has actually closed.
  const closed = Promise.withResolvers<void>()
  const driver = fixture(steps)
  const app = await releaseTest(t,notes,{
    connect:driver.connect,
    run(turn) {
      turn.signal.addEventListener('abort',()=>closed.resolve())
      return driver.run({...turn,call:async operation => {
        if (operation.action === 'move') await closed.promise
        return turn.call(operation)
      }})
    }
  })
  const {page,service,read} = app
  await button(page,'Chat').click()
  await button(page,'Connect Codex').click()
  await send(page,request)
  await chat(page).getByRole('article').getByText(question,{exact:true}).waitFor()
  await page.getByLabel('Your answer').fill(answer)
  await button(page,'Answer').click()
  await chat(page).getByText(answer,{exact:true}).waitFor()
  await page.close()
  closed.resolve()
  const job = await t.waitFor(async () => {
    const state = await service.execute('observer','agent',{action:'status'}) as AgentState
    const [job] = state.jobs
    assert.equal(job.status,partial?'waiting':'done',job.progress)
    if (partial) assert.equal(job.question,rugQuestion)
    return job
  },{timeout:12000})
  const {messages} = readTranscript(read('.space/chats/'+job.conversation+'.md'))
  assert.deepEqual(messages.map(m=>m.text),[request,question,answer,partial?rugQuestion:'Inbox sorted.'])
  assert.ok(messages.every(m=>m.assignment===job.id))
  const changes = () => app.service.workspace.history.rows().reverse()
  const rows = changes()
  assert.deepEqual(rows.map(row=>row.id),job.changes)
  assert.ok(rows.every(row=>row.assignment===job.id))
  const completedMoves = partial ? names.slice(0,2) : names
  const paths = completedMoves.map(name=>['Home/'+name+'.md','Inbox/'+name+'.md'])
  paths[0].push('Guide.md')
  if (partial) paths.push(['Inbox/Duplicate.md'])
  else paths.push(['Home/Plans.md'],['Shopping.md'])
  const git = (...args:string[]) => app.service.workspace.store.git(args).toString()
  assert.deepEqual(rows.map(row=>git('diff','--no-renames','--name-only',row.commit+'^',row.commit)
    .split('\n').filter(path=>path && !path.startsWith('.space/')).sort()),
    paths.map(list=>list.sort()))

  function check(moved:string[],edited:boolean) {
    const expected = {...notes}
    if (partial) delete expected['Inbox/Duplicate.md']
    for (const name of moved) {
      const path = 'Inbox/'+name+'.md'
      expected['Home/'+name+'.md'] = notes[path]
      delete expected[path]
    }
    if (moved.includes('Pendant')) expected['Guide.md'] = 'Light fitting in [[Home/Pendant]].'
    if (edited) {
      expected['Home/Plans.md'] += '\n\n'+update
      expected['Shopping.md'] += '\n\n'+shopping
    }
    const paths = app.service.workspace.store.tree(true).filter(file=>!file.dir && !file.path.startsWith('.space/'))
    assert.deepEqual(Object.fromEntries(paths.map(({path})=>[path,read(path)])),expected)
    assert.equal(git('status','--porcelain'),'')
  }
  check(completedMoves,!partial)
  return {app,check,changes,job,git}
}

test('release · Inbox work finishes without a browser and group redo restores only four changes',async t => {
  const {app,check,changes,job} = await organize(t)
  const page = await app.open()
  await button(files(page),'Home').click()
  for (const name of names) await files(page).getByTitle('Home/'+name+'.md',{exact:true}).waitFor()
  await button(page,'Open in Chat').click()
  await chat(page).getByText(question,{exact:true}).waitFor()
  await chat(page).locator('[data-assignment="'+job.id+'"]').getByText('5 changes').waitFor()
  await button(card(page),'View changes').click()
  assert.equal(await button(card(page),'Undo').count(),5)
  const first = card(page).locator('.change-line').filter({hasText:'Inbox/Pendant.md → Home/Pendant.md'})
  await button(first,'Undo').click()
  await button(first,'Redo').waitFor()
  check(names.slice(1),true)
  await button(card(page),'Undo all').click()
  await button(card(page),'Redo 4').waitFor()
  check([],false)
  await page.reload()
  await chat(page).waitFor()
  await button(page,'Chat history').click()
  await button(chat(page),request).click()
  await button(card(page),'Redo 4').click()
  await button(card(page),'Undo all').waitFor()
  await button(card(page),'View changes').click()
  await button(first,'Redo').waitFor()
  assert.equal(await button(card(page),'Undo').count(),4)
  await openChangeHistory(page)
  await page.getByRole('button',{name:/Codex · 5 changes/}).click()
  await page.locator('.history').getByRole('button',{name:/Inbox\/Pendant.md.*Undone/}).waitFor()
  await app.restart()
  check(names.slice(1),true)
  assert.deepEqual(changes().map(row=>row.state),['Undone','Applied','Applied','Applied','Applied'])
})

test('release · Stop preserves moves and deletion completed without a browser and rejects a late answer',async t => {
  const {app,check,changes,job,git} = await organize(t,true)
  const page = await app.open()
  await button(page,'Chat').getByTitle('Needs your input').waitFor()
  await button(page,'Chat').click()
  await chat(page).getByRole('article').getByText(rugQuestion,{exact:true}).waitFor()
  await page.reload()
  await button(page,'Chat history').getByTitle('Needs your input').waitFor()
  await button(page,'Hide Chat').click()
  await button(page,'Chat').getByTitle('Needs your input').waitFor()
  await button(page,'Chat').click()
  await chat(page).getByRole('article').getByText(rugQuestion,{exact:true}).waitFor()
  await chat(page).getByText(answer,{exact:true}).waitFor()
  await card(page).getByText('3 changes').waitFor()
  await button(card(page),'View changes').click()
  for (const name of names.slice(0,2)) await card(page).getByText('Inbox/'+name+'.md → Home/'+name+'.md').waitFor()
  await card(page).getByText('delete · Inbox/Duplicate.md').waitFor()
  assert.equal(await button(card(page),'Undo').count(),3)
  assert.equal(await button(chat(page),'Delete').count(),0)
  const other = await app.open()
  await button(other,'Chat').getByTitle('Needs your input').waitFor()
  await button(other,'Chat').click()
  // Hold a real answer in transit until Stop has revoked its attempt.
  let delayed:Route|undefined
  await other.route('**/api',route => {
    const request = route.request().postDataJSON()
    if (request.action==='agent' && request.args.action==='answer') delayed = route
    else return route.fallback()
  })
  await chat(other).getByLabel('Your answer').fill('Yes')
  await button(chat(other),'Answer').click()
  const route = await t.waitFor(()=>{ assert.ok(delayed); return delayed },{timeout:12000})
  await button(chat(page),'Stop Codex').click()
  await chat(page).getByText('Stopped',{exact:true}).waitFor()
  assert.equal(await button(chat(page),'Answer').count(),0)
  const index = git('ls-files','--stage','-z')
  const head = git('rev-parse','HEAD')
  const rejected = other.waitForResponse(response=>response.request()===route.request())
  await route.continue()
  const response = await rejected
  assert.equal(response.status(),400)
  assert.match((await response.json()).error,/no longer active/)
  assert.equal(git('ls-files','--stage','-z'),index)
  assert.equal(git('rev-parse','HEAD'),head)
  const fresh = await app.restart()
  await button(fresh,'Open in Chat').click()
  await card(fresh).getByText('3 changes').waitFor()
  await button(chat(fresh),'Retry').waitFor()
  assert.equal(await button(chat(fresh),'Answer').count(),0)
  assert.deepEqual(changes().map(row=>row.id),job.changes)
  assert.equal(JSON.parse(app.read('.space/assignments/'+job.id+'.json')).status,'stopped')
  check(names.slice(0,2),false)
})

test('release · a pinned discussion survives browsing, search, selective undo and a new Codex session',async t => {
  const path = 'Overview.md'
  const initial = '# Overview\n\n## Navigation'
  const recorded = initial+'\n\nCtrl+K opens search.'
  const prose = '\n\nKeep the toolbar near the tabs.'
  const continued = initial+prose+'\n\nEscape closes search.'
  const first = 'Record our choice of Ctrl+K for search'
  const reply = 'Shortcut recorded in [Navigation](Overview.md#Navigation).'
  const followup = 'Add Escape to close search'
  const prompts:{conversation:string,context:Context,messages:ChatMessage[]}[] = []
  const app = await releaseTest(t,{[path]:initial,'Research.md':'# Research\n\nCompare keyboard layouts.'},fixture(turn=>{
    const prompt = JSON.parse(turn.prompt)
    prompts.push(prompt)
    const again = prompts.length>1
    const before = again?initial+prose:initial
    return [
      {action:'read',args:{path:prompt.context.pin},expect:again?'toolbar':'Navigation'},
      {action:'patch',op:'record',requested:true,args:{base:revision(before),
        patch:'*** Begin Patch\n*** Update File: '+prompt.context.pin+'\n@@\n '+before.split('\n').at(-1)+
          '\n+\n+'+(again?'Escape closes search.':'Ctrl+K opens search.')+'\n*** End Patch'},expect:path},
      {delta:again?'Added Escape. See the [earlier entry](space:chat/'+prompt.conversation+'/'+prompt.messages[1].id+').':reply}
    ]
  }))
  const {page,read} = app
  await button(files(page),'Overview').click()
  await button(page,'Chat').click()
  await button(page,'Connect Codex').click()
  await button(chat(page),'Pin current note').click()
  await button(files(page),'Research').click()
  await button(chat(page),'Overview').waitFor()
  await send(page,first)
  await chat(page).getByRole('article').getByRole('link',{name:'Navigation'}).waitFor()
  assert.equal(prompts[0].context.path,'Research.md')
  assert.equal(prompts[0].context.pin,path)
  assert.equal(read(path),recorded)
  await page.getByRole('heading',{name:'Research'}).waitFor()
  const transcript = () => readTranscript(read('.space/chats/'+prompts[0].conversation+'.md'))
  const saved = transcript()
  assert.equal(saved.pin,path)
  assert.deepEqual(saved.messages.map(m=>m.text),[first,reply])

  await page.keyboard.press('Control+k')
  await button(page,'Chats').click()
  const query = page.getByRole('combobox',{name:'Search Space'})
  await query.fill('shortcut')
  const hit = page.getByRole('group',{name:'Chats'}).getByRole('option',{name:/Shortcut/})
  await hit.click()
  const selected = chat(page).locator('article[aria-current=true]')
  await selected.getByText('Shortcut',{exact:true}).waitFor()
  assert.equal(await selected.getAttribute('data-message'),saved.messages[1].id)
  await button(chat(page),'Results').click()
  await hit.waitFor()
  assert.equal(await hit.getAttribute('aria-selected'),'true')
  assert.equal(await button(page,'Chats').getAttribute('aria-pressed'),'true')
  assert.equal(await query.inputValue(),'shortcut')
  await hit.click()
  await selected.getByRole('link',{name:'Navigation'}).click()
  await page.waitForFunction(()=>window.getSelection()?.toString()==='Navigation')

  await button(files(page),'Research').click()
  await card(page).getByRole('button',{name:/Overview.md/}).click()
  await card(page).getByText(/\+ Ctrl\+K opens search/).waitFor()
  await button(card(page),'Open note').click()
  await page.getByRole('heading',{name:'Overview'}).waitFor()
  await button(page,'Edit Markdown').click()
  await page.getByRole('textbox',{name:'Markdown'}).press('Control+End')
  await page.keyboard.insertText(prose)
  await page.keyboard.press('Control+s')
  await t.waitFor(() => assert.equal(read(path),recorded+prose))
  await button(card(page),'Undo').click()
  await button(card(page),'Redo').waitFor()
  assert.equal(read(path),initial+prose)
  await button(page,'Read note').click()
  await page.getByText(prose.trim(),{exact:true}).waitFor()

  const fresh = await app.restart()
  await button(fresh,'Open in Chat').click()
  await button(card(fresh),'Redo').waitFor()
  await button(chat(fresh),'Overview').waitFor()
  assert.equal(read(path),initial+prose)
  await button(fresh,'Connect Codex').click()
  await send(fresh,followup)
  await chat(fresh).getByRole('article').getByRole('link',{name:'earlier entry'}).click()
  const cited = chat(fresh).locator('article[aria-current=true]')
  await cited.getByRole('link',{name:'Navigation'}).waitFor()
  assert.equal(await cited.getAttribute('data-message'),saved.messages[1].id)
  assert.equal(prompts.length,2)
  assert.equal(prompts[1].conversation,saved.id)
  assert.equal(prompts[1].context.pin,path)
  assert.deepEqual(prompts[1].messages.slice(0,2),saved.messages)
  assert.deepEqual(transcript().messages.map(m=>m.text),[first,reply,followup,
    'Added Escape. See the [earlier entry](space:chat/'+saved.id+'/'+saved.messages[1].id+').'])
  await button(card(fresh).last(),'Undo').waitFor()
  await button(card(fresh).first(),'Redo').waitFor()
  assert.equal(read(path),continued)
  assert.equal(read('Research.md'),'# Research\n\nCompare keyboard layouts.')
  assert.equal(app.service.workspace.store.git(['status','--porcelain']).toString(),'')
})
