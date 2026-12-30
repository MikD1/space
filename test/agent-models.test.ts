import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import type { ModelChoice } from '../shared/models.ts'
import { readTranscript, writeTranscript } from '../shared/search.ts'
import { start } from '../server/http.ts'
import { helpers, local } from './control.ts'

const models = [
  {model:'study-model',displayName:'Study',isDefault:true,defaultEffort:'medium',efforts:['medium','high']},
  {model:'quick-model',displayName:'Quick',isDefault:false,defaultEffort:'low',efforts:['low']}
]
const study = {model:'study-model',effort:'medium'}
const high = {...study,effort:'high'}
const quick = {model:'quick-model',effort:'low'}
const request = (id:string, conversation?:string, codex?:ModelChoice) => ({
  action:'send' as const,id,conversation,text:'Read my plan',context:{timezone:'UTC'},codex
})

test('a catalog without a default needs an explicit choice before a turn starts',async t => {
  const {agent,control} = await local(t)
  control.driver.connect = async () => [models[1]]
  assert.equal((await agent({action:'connect'})).connected,true)
  await assert.rejects(agent(request('ask')),/No default Codex model/)
  await assert.rejects(agent(request('chat','thread')),/No default Codex model/)
  assert.equal(Boolean(control.turn),false)
  await agent(request('chat','thread',quick))
  assert.deepEqual(control.turn.codex,quick)
})

test('attempts capture separate choices, duplicate sends preserve identity and Retry uses current settings',async t => {
  const {agent,app,control,job,chat,root} = await local(t)
  control.driver.connect = async () => models
  const choose = (scope:string,choice:ModelChoice) => app.execute('window','setModel',{
    scope,choice,base:app.workspace.store.revision('.space/settings.json')
  },randomUUID())
  const connect = await agent({action:'connect'})
  assert.deepEqual(connect.models,models)
  assert.equal(Boolean(control.turn),false)
  await agent(request('one','old'))
  const first = control.turn
  assert.deepEqual(first.codex,study)
  assert.equal((await chat('old')).codex,undefined)
  await choose('chat',high)
  await choose('overlay',quick)
  await agent(request('one','old'))
  assert.equal(control.turn,first)
  assert.deepEqual(first.codex,study)
  await agent(request('two'))
  const overlay = control.turn
  assert.deepEqual(overlay.codex,quick)
  await assert.rejects(overlay.call({action:'chatModel',args:{previous:null,choice:high}}),/conversation/)
  await assert.rejects(agent(request('forged',undefined,study)),/Search Space/)
  await choose('overlay',study)
  const {id,attempt} = await job('two')
  await agent({action:'stop',id,attempt})
  await agent({action:'retry',id,attempt})
  assert.deepEqual(control.turn.codex,study)
  assert.equal((await agent({action:'status'})).chats.length,1)
  await app.close()

  const reopened = await start(root,0,control.driver)
  try {
    const restored = helpers(reopened,()=>'new-window')
    await restored.agent({action:'connect'})
    const pending = await restored.job('one')
    assert.equal(pending.status,'interrupted')
    await restored.agent({action:'retry',id:pending.id,attempt:pending.attempt})
    assert.deepEqual(control.turn.codex,high)
    assert.equal((await restored.chat('old')).codex,undefined)
    assert.doesNotMatch(control.turn.prompt,/study-model|quick-model/)
  } finally { await reopened.close() }
})

test('a chat pair survives pin, move and clarification, stays scoped, and resets without an extra message',async t => {
  const {agent,app,control,chat,call,job} = await local(t,{'Plan.md':'# Trip'})
  control.driver.connect = async () => models
  await agent({action:'connect'})
  const input = request('draft','discussion',quick)
  const saved = await agent(input)
  assert.deepEqual(saved.chats[0].codex,quick)
  assert.deepEqual(control.turn.codex,quick)
  assert.doesNotMatch(control.turn.prompt,/quick-model/)
  await agent(input)
  await assert.rejects(agent({...input,codex:study}),/different request/)
  await agent({action:'pin',conversation:'discussion',path:'Plan.md'})
  await call('move',{path:'Plan.md',to:'Trip.md',base:app.workspace.store.revision('Plan.md')},'move')
  const pinned = await chat('discussion')
  assert.equal(pinned.pin,'Trip.md')
  assert.deepEqual(pinned.codex,quick)
  await assert.rejects(call('chatModel',{previous:quick,choice:high,conversation:'other'}))
  await assert.rejects(call('chatModel',{previous:quick,choice:{...quick,effort:'high'}}),/unavailable/)
  await call('chatModel',{previous:quick,choice:high})
  const change = {action:'chatModel',conversation:'discussion',previous:quick,choice:null} as const
  await assert.rejects(agent(change),/Stale revision/)
  assert.deepEqual((await chat('discussion')).codex,high)
  const reply = call('ask',{question:'Where?'})
  const {id,attempt,questionId} = await job('draft')
  await agent({action:'answer',id,attempt,questionId:questionId!,text:'Kyoto'})
  assert.equal(await reply,'Kyoto')
  assert.deepEqual(control.turn.codex,quick)
  await agent({action:'stop',id,attempt})
  await assert.rejects(agent(request('existing','discussion',study)),/already exists/)
  await agent({action:'retry',id,attempt})
  assert.deepEqual(control.turn.codex,high)
  assert.doesNotMatch(control.turn.prompt,/study-model|quick-model/)
  const before = await chat('discussion')
  await agent({...change,previous:high})
  const after = await chat('discussion')
  assert.equal(after.codex,undefined)
  assert.deepEqual(after.messages,before.messages)
  assert.equal(after.pin,'Trip.md')
  const text = String(app.workspace.store.read('.space/chats/discussion.md'))
  assert.ok(!('codex' in readTranscript(text)))
  assert.equal(app.workspace.history.rows().length,1)
})

test('missing or malformed choices preserve the conversation and leave unrelated requests usable',async t => {
  const transcript = (codex:unknown) => writeTranscript({
    id:'older',title:'Question',messages:[{id:'m',role:'user',text:'Question'}],codex,codexError:'external'
  })
  const path = '.space/chats/older.md'
  const {app,agent,chat,put,control} = await local(t,{[path]:transcript(quick)})
  control.driver.connect = async () => []
  assert.equal((await agent({action:'connect'})).connected,false)
  control.driver.connect = async () => [models[0]]
  const status = await agent({action:'connect'})
  assert.equal(status.chats[0].codexError,undefined)
  await assert.rejects(agent(request('missing','older')),/unavailable/)
  await assert.rejects(agent(request('draft','new',quick)),/unavailable/)
  assert.equal(app.workspace.store.read('.space/chats/new.md'),null)
  assert.equal(Boolean(control.turn),false)
  await agent(request('overlay'))
  assert.deepEqual(control.turn.codex,study)
  await agent({action:'chatModel',conversation:'older',previous:quick,choice:null})
  put(path,transcript({bad:'unsafe'}))
  app.workspace.poll()
  const older = await chat('older')
  assert.equal(older.codex,undefined)
  assert.match(older.codexError!,/Invalid conversation/)
  assert.doesNotMatch(JSON.stringify(older),/unsafe|external/)
  assert.equal(older.messages[0].text,'Question')
  await assert.rejects(agent(request('missing','older')),/Invalid conversation/)
  await agent({action:'chatModel',conversation:'older',previous:null,choice:null})
  await agent(request('missing','older'))
  assert.deepEqual(control.turn.codex,study)
  assert.equal((await chat('older')).messages.length,2)
})

test('a malformed Chat default leaves Search Space and explicit conversation choices usable',async t => {
  const {agent,control} = await local(t,{
    '.space/settings.json':JSON.stringify({codex:{chat:{model:'broken'},overlay:quick}})
  })
  control.driver.connect = async () => models
  await agent({action:'connect'})
  await assert.rejects(agent(request('broken','old')),/settings/i)
  await agent(request('single'))
  assert.deepEqual(control.turn.codex,quick)
  await agent(request('explicit','new',high))
  assert.deepEqual(control.turn.codex,high)
})
