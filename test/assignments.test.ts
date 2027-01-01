import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import type { AgentRequest, AgentState, Chat } from '../shared/agent.ts'
import type { Row } from '../shared/model.ts'
import type { Driver, Turn } from '../server/driver.ts'
import { AssignmentFiles, type Assignment } from '../server/assignment-files.ts'
import { start } from '../server/http.ts'
import { Store } from '../server/store.ts'
import { Workspace } from '../server/workspace.ts'
import { connectFixture } from './fixture.ts'

class Runtime implements Driver {
  turns: (Turn & {finish:()=>void, fail:(error:Error)=>void})[] = []
  error?:Error
  async connect() {
    if (this.error) throw this.error
    return connectFixture()
  }
  run(turn:Turn) {
    return new Promise<void>((finish,fail) => {
      this.turns.push({...turn,finish,fail})
      turn.signal.addEventListener('abort',() => fail(Error('Interrupted')))
    })
  }
}

async function fixture(t:TestContext) {
  const root = mkdtempSync(join(tmpdir(),'space-jobs-'))
  const driver = new Runtime()
  let app:Awaited<ReturnType<typeof start>>
  t.after(async () => {
    await app?.close()
    rmSync(root,{recursive:true,force:true})
  })
  const restart = async (path = root) => {
    await app?.close()
    app = await start(path,0,driver)
    return app.workspace
  }
  const action = (request:AgentRequest = {action:'status'}, window = 'original') =>
    app.execute(window,'agent',request) as Promise<AgentState>
  const chat = (conversation = 'chat') => app.execute('other','agent',{action:'chat',conversation}) as Promise<Chat>
  const job = async (id:string) => (await action()).jobs.find(j => j.id === id)!
  const connect = () => action({action:'connect'})
  return {root,driver,restart,action,chat,job,connect}
}

const send = (id:string, conversation?:string):Extract<AgentRequest,{action:'send'}> => ({
  action:'send', id, conversation, context:{timezone:'Asia/Tokyo'}, text:'Request ' + id
})

test('ordered message IDs survive completion, clarification and a second stream',async t => {
  const {restart,connect,driver,action,chat,job} = await fixture(t)
  const workspace = await restart()
  await connect()
  const {id,attempt} = (await action(send('guide','chat'))).jobs[0]
  const [turn] = driver.turns
  const first = {id:'provider-first',phase:'commentary'} as const
  const second = {id:'provider-second'}
  const question = {id:'provider-question',phase:'commentary'} as const
  turn.delta('Looking ',first)
  turn.delta('Choose ',second)
  turn.delta('for travel notes.',first)
  const initial = (await job(id)).stream!
  assert.deepEqual(initial.map(m => [m.text,m.phase]),[
    ['Looking for travel notes.','commentary'],['Choose ',undefined]
  ])
  turn.completed('I found no rankings.',{...second,phase:'commentary'})
  turn.delta('Which folder?',question)
  const stream = (await job(id)).stream!
  assert.deepEqual(stream.slice(0,2).map(m => m.id),initial.map(m => m.id))
  assert.equal(stream[1].phase,'commentary')
  assert.equal(stream[1].text,'I found no rankings.')
  assert.doesNotMatch(workspace.store.localJob(id)!.toString(),/provider-/)
  const answer = turn.call({action:'ask',args:{question:'Which folder?'}})
  const waiting = await job(id)
  assert.equal(waiting.stream,undefined)
  assert.equal((await action()).chats[0].preview,'Which folder?')
  const saved = (await chat()).messages.slice(1)
  assert.deepEqual(saved.map(m => m.id),stream.map(m => m.id))
  assert.equal(saved[2].question,true)
  assert.equal(saved[2].phase,undefined)
  await action({action:'answer',id,attempt,questionId:waiting.questionId!,text:'Trips'})
  assert.equal(await answer,'Trips')
  turn.completed('Changed after the question.',question)
  turn.delta('Saving.',{id:'provider-third',phase:'commentary'})
  turn.delta('Guide ready.',{id:'provider-last',phase:'final_answer'})
  const final = (await job(id)).stream!
  assert.deepEqual(final.map(m => m.text),['Saving.','Guide ready.'])
  turn.finish()
  await setImmediate()
  assert.equal((await job(id)).stream,undefined)
  assert.equal((await action()).chats[0].preview,'Guide ready.')
  await restart()
  const reopened = (await chat()).messages.slice(1)
  assert.deepEqual(reopened.slice(0,3),saved)
  assert.equal(reopened[3].text,'Trips')
  assert.deepEqual(reopened.slice(4),final)
})

test('late completions correct a paused draft in place and preserve intervening edits',async t => {
  const {root,restart,connect,driver,action,chat,job} = await fixture(t)
  const {store} = await restart()
  await connect()
  const {id,attempt} = (await action(send('late','chat'))).jobs[0]
  const [turn] = driver.turns
  const item = {id:'draft',phase:'commentary'} as const
  const alternative = {id:'alternative',phase:'commentary'} as const
  turn.delta('Draft.',item)
  turn.delta('Original.',alternative)
  const reply = turn.call({action:'ask',args:{question:'Which city?'}})
  const waiting = await job(id)
  const before = (await chat()).messages
  turn.completed('Kyoto is an option.',{id:item.id,phase:'partial_answer'})
  const corrected = (await chat()).messages
  assert.deepEqual(corrected.map(m => m.id),before.map(m => m.id))
  assert.deepEqual(corrected[1],{...before[1],text:'Kyoto is an option.',phase:'partial_answer'})
  assert.equal((await job(id)).question,waiting.question)
  const path = join(root,'.space/chats/chat.md')
  writeFileSync(path,readFileSync(path,'utf8').replace('Original.','Edited.'))
  const head = store.git(['rev-parse','HEAD']).toString()
  turn.completed('Replacement.',alternative)
  assert.equal(store.git(['rev-parse','HEAD']).toString(),head)
  assert.equal((await chat()).messages[2].text,'Edited.')
  await action({action:'answer',id,attempt,questionId:waiting.questionId!,text:'Kyoto'})
  assert.equal(await reply,'Kyoto')
  turn.finish()
  await setImmediate()
  assert.deepEqual((await chat()).messages.slice(1).map(m => m.text),
    ['Kyoto is an option.','Edited.','Which city?','Kyoto'])
})

test('inbox clarifications, five receipts and group undo survive a new window and restart', async t => {
  const {root,action,restart,connect,driver,chat,job} = await fixture(t)
  mkdirSync(join(root,'Inbox'))
  const paths = ['Inbox/A.md','Inbox/B.md','Inbox/C.md','Tasks.md','Decisions.md']
  for (const path of paths) writeFileSync(join(root,path),'First paragraph.\n')
  const workspace = await restart()
  const request = send('inbox','chat')
  request.context = {...request.context,path:'tasks',settings:{name:'Today'},filters:{done:false},
    selection:['book-3'],mentions:['Inbox/B.md'],pin:paths[0],quote:{path:paths[0],text:'First paragraph.'}}
  assert.equal((await action()).connected,false)
  await assert.rejects(action(request),/Connect/)
  driver.error = Error('Install the Codex CLI.')
  assert.match((await connect()).error!,/Install/)
  assert.equal(driver.turns.length,0)
  driver.error = undefined
  await connect()
  const {attempt} = (await action(request)).jobs[0]
  const record = '.space/assignments/inbox.json'
  assert.equal(JSON.parse(workspace.store.git(['show','HEAD:'+record]).toString()).status,'running')
  await action(request,'replacement')
  assert.equal(driver.turns.length,1)
  await assert.rejects(action({...request,text:'changed'}),/different/)
  await assert.rejects(action(send('other','chat')),/progress/)
  const turn = driver.turns[0]
  for (const text of ['Asia/Tokyo','First paragraph.','Today','"done":false','book-3','Inbox/B.md'])
    assert.ok(turn.prompt.includes(text))
  turn.progress('Reading Inbox')
  turn.completed('I can merge the lists.',{id:'proposal'})
  assert.equal((await job('inbox')).progress,'Reading Inbox')
  const answer = turn.call({action:'ask',args:{question:'One list or two?'}})
  const waiting = (await action({action:'status'},'replacement')).jobs[0]
  assert.equal(waiting.status,'waiting')
  assert.equal(waiting.question,'One list or two?')
  assert.equal((await chat()).messages.at(-1)?.text,waiting.question)
  await action({action:'answer',id:'inbox',attempt,questionId:waiting.questionId!,text:'Keep one list'},'replacement')
  assert.equal(await answer,'Keep one list')
  const input = {path:paths[0],rev:workspace.store.revision(paths[0])}
  await turn.call({action:'processed',args:input})
  const items = paths.map((path,i) => {
    const base = workspace.store.revision(path)
    return {action:i<3 ? 'move' : 'replace',op:'step'+i,requested:i!==4,
      args:i<3 ? {path,rev:base,to:path.slice(6)} : {path,rev:base,from:{text:'First paragraph.\nUpdated '+i}}}
  })
  const receipts = await turn.call({action:'batch',args:{items}}) as {result:{change:Row}}[]
  const ids = receipts.map(r => r.result.change.id)
  assert.equal(ids.length,5)
  assert.deepEqual((await job('inbox')).changes,ids)
  assert.deepEqual((await job('inbox')).unsolicited,[ids[4]])
  turn.completed('Complete.',{id:'summary'})
  turn.finish()
  await setImmediate()
  assert.equal((await job('inbox')).status,'done')
  assert.equal(workspace.store.read(record),null)
  assert.deepEqual(workspace.store.git(['diff','--name-status','HEAD^','HEAD']).toString().trim().split('\n'),
    ['D\t'+record,'M\t.space/chats/chat.md'])
  const saved = await chat()
  assert.deepEqual(saved.messages.map(m => m.text),[
    request.text,'I can merge the lists.','One list or two?','Keep one list','Complete.'
  ])
  assert.ok(saved.messages.every(m => m.assignment === 'inbox'))
  assert.equal(saved.pin,'A.md')
  assert.deepEqual(saved.messages[0].quote,{path:'A.md',text:'First paragraph.'})
  assert.equal(workspace.history.rows().length,5)
  workspace.execute('undo',{id:ids[0]},'single',{window:'replacement'})
  workspace.execute('undoGroup',{assignment:'inbox'},'rest',{window:'replacement'})
  const undone = await chat()
  assert.equal(undone.pin,'Inbox/A.md')
  assert.equal(undone.messages[0].quote?.path,'Inbox/A.md')
  assert.deepEqual(undone.messages.map(m => m.id),saved.messages.map(m => m.id))
  const reopened = await restart()
  assert.deepEqual(await chat(),undone)
  assert.deepEqual((await job('inbox')).changes,ids)
  assert.deepEqual((await job('inbox')).unsolicited,[ids[4]])
  assert.equal((await job('inbox')).attempt,attempt)
  assert.deepEqual((await job('inbox')).processed,[input])
  await action(request)
  await assert.rejects(action({...request,text:'changed'}),/different/)
  assert.equal(driver.turns.length,1)
  assert.deepEqual(reopened.history.members('inbox',true),ids.slice(1))
  reopened.execute('redoGroup',{assignment:'inbox'},'redo',{window:'new'})
  assert.equal(reopened.history.findOp('inbox:step0')?.state,'Undone')
  assert.equal(reopened.history.rows().filter(row => row.state === 'Applied').length,4)
  await connect()
  await action(send('followup','chat'))
  const followup = driver.turns[1]
  assert.ok(followup.prompt.includes('Keep one list'))
  assert.ok(followup.prompt.includes(saved.messages.at(-1)!.id))
  assert.equal((await chat()).pin,'Inbox/A.md')
  followup.finish()
})

test('overlapping chats have independent attempts and only the active retry can delete', async t => {
  const {root,restart,action,connect,driver,job} = await fixture(t)
  const path = 'Draft.md'
  writeFileSync(join(root,path),'Keep me')
  const workspace = await restart()
  await connect()
  await action(send('first','chat'))
  await action(send('second','elsewhere'),'other')
  const [first,second] = driver.turns
  const deletion = {action:'delete',args:{path,rev:workspace.store.revision(path)},op:'remove'}
  const pending = assert.rejects(first.call({action:'ask',args:{question:'Which draft?'}}),/active|unavailable/)
  const {id,attempt,questionId} = await job('first')
  assert.ok(questionId)
  const answer = {action:'answer',id,attempt,questionId,text:path} as const
  await assert.rejects(action({...answer,questionId:'wrong'}),/changed/)
  await assert.rejects(first.call(deletion),/Waiting/)
  second.delta('Other chat continues',{id:'ongoing'})
  await action({action:'stop',id,attempt})
  await pending
  assert.ok(first.signal.aborted)
  assert.ok(!second.signal.aborted)
  assert.deepEqual((await job('second')).stream?.map(m => m.text),['Other chat continues'])
  await assert.rejects(action(answer),/active/)
  await action({action:'retry',id,attempt},'replacement')
  const fresh = await job(id)
  assert.notEqual(fresh.attempt,attempt)
  await assert.rejects(action(answer),/active/)
  await assert.rejects(action({action:'stop',id,attempt}),/active/)
  await assert.rejects(first.call(deletion),/active/)
  first.delta('stale',{id:'late'})
  assert.equal((await job(id)).partial,'')
  assert.equal((await job(id)).stream,undefined)
  assert.equal(workspace.store.read(path)?.toString(),'Keep me')
  assert.deepEqual(workspace.history.rows(),[])
  const retry = driver.turns[2]
  const {change} = await retry.call(deletion) as {change:Row}
  assert.equal(change.attempt,fresh.attempt)
  assert.equal(workspace.store.read(path),null)
  assert.deepEqual((await job(id)).changes,[change.id])
  assert.deepEqual((await job('second')).changes,[])
  second.finish()
  retry.finish()
})

test('lost tool reply and an interrupted stream recover from disk without reapplying a later undo', async t => {
  const {root,restart,action,connect,driver,chat,job} = await fixture(t)
  const path = 'Decisions.md'
  writeFileSync(join(root,path),'Introduction\n')
  const space = await restart()
  await connect()
  await action(send('decision','chat'))
  const turn = driver.turns[0]
  const base = space.store.revision(path)
  await turn.call({action:'processed',args:{path,rev:base}})
  const edit = {action:'replace',op:'record',args:{path,rev:base,from:{text:'Introduction\nSingle workspace.\n'}}}
  const {change} = await turn.call(edit) as {change:Row}
  turn.progress('Reporting')
  turn.delta('Reviewing the edit.',{id:'update',phase:'commentary'})
  turn.delta('Partial report',{id:'answer',phase:'partial_answer'})
  const pending = (await job('decision')).stream!
  assert.deepEqual(pending.map(m => m.phase),['commentary','partial_answer'])
  // Copy during the run, before the service gets a chance to close cleanly.
  const snapshot = mkdtempSync(join(tmpdir(),'space-job-crash-'))
  cpSync(root,snapshot,{recursive:true})
  const recovered = await restart(snapshot)
  t.after(() => rmSync(snapshot,{recursive:true,force:true}))
  const {id,attempt,status,changes} = await job('decision')
  assert.equal(status,'interrupted')
  assert.deepEqual(changes,[change.id])
  assert.equal((await chat()).messages.at(-1)?.text,'Partial report')
  assert.deepEqual((await chat()).messages.slice(1),pending)
  const retry = {action:'retry',id,attempt} as const
  await assert.rejects(action(retry),/Connect/)
  recovered.execute('undo',{id:change.id},'manual',{window:'new'})
  await connect()
  await action(retry)
  const resumed = driver.turns[1]
  for (const word of ['Undone','record',change.id,base,'Partial report']) assert.ok(resumed.prompt.includes(word))
  const prior = await resumed.call(edit) as {change:Row}
  assert.equal(prior.change.id,change.id)
  assert.equal(prior.change.state,'Undone')
  assert.equal(recovered.store.read(path)?.toString(),'Introduction\n')
  assert.equal(recovered.history.rows().length,1)
  resumed.fail(Object.assign(Error('Sign in again.'),{name:'Disconnected'}))
  await setImmediate()
  assert.equal((await job(id)).status,'failed')
  assert.equal((await action()).connected,false)
  assert.deepEqual((await job(id)).changes,[change.id])
  await restart(snapshot)
  assert.equal((await chat()).messages.filter(m => m.text === 'Partial report').length,1)
})

test('a rejected send removes only its own unpublished one-off prompt',async t => {
  const {root,restart,action,connect,driver} = await fixture(t)
  writeFileSync(join(root,'.gitignore'),'/.space/assignments/\n')
  const {store} = await restart()
  await connect()
  const request = send('private')
  await assert.rejects(action(request),/ignored by/)
  assert.equal(store.localJob(request.id),null)
  assert.deepEqual((await action()).jobs,[])
  const existing = Buffer.from('Keep this checkpoint')
  store.localJob(request.id,existing)
  await assert.rejects(action(request),/checkpoint already exists/)
  await assert.rejects(action({...request,conversation:'chat'}),/checkpoint already exists/)
  assert.deepEqual(store.localJob(request.id),existing)
  assert.equal(driver.turns.length,0)
  assert.doesNotMatch(store.git(['log','-p','--all']).toString(),/Request private/)
})

function interruptedSend(root:string, point:string) {
  const store = new Store(root,phase => { if (phase === point) throw Error('crash') })
  const files = new AssignmentFiles(new Workspace(store))
  const entry:Assignment = {
    base:'absent',hash:'fixture',context:{timezone:'UTC'},overlay:[],
    job:{id:'send',attempt:'first',status:'running',time:new Date().toISOString(),
      partial:'',progress:'Working',changes:[],unsolicited:[]}
  }
  const message = {id:'request',role:'user' as const,text:'Local question',assignment:'send'}
  assert.throws(() => files.save(entry,{},message),/crash/)
  assert.match(store.localJob('send')!.toString(),/Local question/)
  assert.doesNotMatch(readFileSync(join(root,'.space/pending/write.json'),'utf8'),/Local question/)
}

test('an unpublished one-off send rolls back its checkpoint and can be sent again',async t => {
  const {root,restart,action,connect,driver} = await fixture(t)
  interruptedSend(root,'before-ref')
  const recovered = await restart()
  assert.equal(recovered.store.localJob('send'),null)
  assert.deepEqual((await action()).jobs,[])
  await connect()
  await action(send('send'))
  assert.match(driver.turns[0].prompt,/Request send/)
  assert.doesNotMatch(driver.turns[0].prompt,/Local question/)
})

test('rolling back a one-off send preserves an intervening checkpoint',async t => {
  const {root} = await fixture(t)
  interruptedSend(root,'before-ref')
  writeFileSync(join(root,'.space/pending/job-send.json'),'Outside checkpoint')
  const recovered = new Store(root)
  assert.equal(recovered.localJob('send')!.toString(),'Outside checkpoint')
  assert.match(recovered.warning,/Recovery conflict/)
})

test('a published one-off send retains its checkpoint for journal recovery',async t => {
  const {root,restart,action,connect,driver,job} = await fixture(t)
  interruptedSend(root,'after-ref')
  const recovered = await restart()
  assert.equal((await job('send')).status,'interrupted')
  await connect()
  await action({action:'retry',id:'send',attempt:'first'})
  assert.match(driver.turns[0].prompt,/Local question/)
  assert.doesNotMatch(recovered.store.git(['log','-p','--all']).toString(),/Local question/)
})

test('overlay input survives disconnect and interrupted Retry without appearing in Git or Chats', async t => {
  const {root,restart,action,connect,driver,job} = await fixture(t)
  await restart()
  await connect()
  const request = {...send('overlay'),text:'Private prompt',context:{timezone:'UTC',selection:'Private context'}}
  await action(request)
  const first = driver.turns[0]
  const question = first.call({action:'ask',args:{question:'Private question'}})
  const pending = (await action({action:'status'},'other')).jobs[0]
  assert.equal(pending.question,'Private question')
  const {id,attempt} = pending
  await action({action:'answer',id,attempt,questionId:pending.questionId!,text:'Private answer'},'other')
  assert.equal(await question,'Private answer')
  first.delta('Private partial',{id:'draft'})
  const reopened = await restart()
  assert.equal((await job(id)).status,'interrupted')
  assert.equal((await job(id)).partial,'Private partial')
  await connect()
  await action({action:'retry',id,attempt})
  const retry = driver.turns[1]
  assert.match(retry.prompt,/Private prompt/)
  assert.match(retry.prompt,/Private answer/)
  retry.completed('Private reply',{id:'answer'})
  retry.finish()
  await setImmediate()
  const state = await action()
  assert.deepEqual(state.chats,[])
  assert.equal(state.jobs[0].partial,'Private reply')
  assert.equal(reopened.history.rows().length,0)
  assert.equal(reopened.store.localJob(id),null)
  assert.doesNotMatch(reopened.store.git(['log','-p','--all']).toString(),/Private /)
  assert.equal(reopened.store.git(['ls-files','.space']).toString(),'')
  const copy = mkdtempSync(join(tmpdir(),'space-finished-'))
  t.after(() => rmSync(copy,{recursive:true,force:true}))
  execFileSync('git',['clone','-q','--no-local',root,copy])
  await restart(copy)
  const restored = await job(id)
  assert.equal(restored.status,'done')
  assert.equal(restored.attempt,state.jobs[0].attempt)
  assert.equal(restored.partial,'')
  assert.deepEqual((await action(request)).chats,[])
  await assert.rejects(action({...request,text:'different'}),/different/)
  assert.equal(driver.turns.length,2)
})

for (const point of ['before-ref','after-ref']) {
  test('a crash '+point+' keeps the final reply and completion consistent',async t => {
    const {root,restart,job,chat} = await fixture(t)
    let crash = false
    const store = new Store(root,phase => { if (crash && phase === point) throw Error('crash') })
    const files = new AssignmentFiles(new Workspace(store))
    const entry:Assignment = {
      base:'absent',hash:'fixture',context:{timezone:'UTC'},
      job:{id:'finish',attempt:'first',conversation:'chat',status:'running',time:new Date().toISOString(),
        partial:'',progress:'Working',changes:[],unsolicited:[]}
    }
    files.save(entry,{}, {id:'request',role:'user',text:'Question',assignment:'finish'},files.prepareChat('chat','Test'))
    entry.job.stream = [{id:'reply',role:'assistant',assignment:'finish',phase:'final_answer',text:'Answer'}]
    files.checkpoint(entry)
    crash = true
    assert.throws(() => files.save(entry,{status:'done'}),/crash/)
    assert.ok(store.localJob('finish'))
    const recovered = await restart()
    const published = point === 'after-ref'
    assert.equal((await job('finish')).status,published ? 'done' : 'interrupted')
    assert.equal(recovered.store.read('.space/assignments/finish.json') === null,published)
    assert.equal(recovered.history.completions().length,published ? 1 : 0)
    assert.equal(recovered.store.localJob('finish'),null)
    assert.deepEqual((await chat()).messages.map(m => m.text),['Question','Answer'])
    assert.deepEqual((await chat()).messages.at(-1),entry.job.stream[0])
    assert.equal(recovered.store.git(['status','--porcelain']).toString(),'')
  })
}

test('a damaged local stream cannot hide committed receipts or the original transcript', async t => {
  const {root,restart,action,connect,driver,chat,job} = await fixture(t)
  await restart()
  await connect()
  await action(send('recover','chat'))
  const turn = driver.turns[0]
  const {change} = await turn.call({action:'create',op:'one',args:{
    path:'New.md',from:{text:'Saved'}
  }}) as {change:Row}
  const copy = mkdtempSync(join(tmpdir(),'space-damaged-'))
  cpSync(root,copy,{recursive:true})
  t.after(() => rmSync(copy,{recursive:true,force:true}))
  writeFileSync(join(copy,'.space/pending/job-recover.json'),'{')
  await restart(copy)
  const recovered = await job('recover')
  assert.equal(recovered.status,'interrupted')
  assert.deepEqual(recovered.changes,[change.id])
  assert.deepEqual(recovered.unsolicited,[change.id])
  assert.equal((await chat()).messages[0].text,'Request recover')
})

test('two consecutive questions reject a delayed answer from a previous prompt in another window',async t => {
  const {restart,connect,driver,action,job} = await fixture(t)
  await restart()
  await connect()
  await action(send('ask','questions'))
  const ask = () => driver.turns[0].call({action:'ask',args:{question:'Next destination?'}})
  const first = ask()
  const {attempt,questionId} = await job('ask')
  const reply = {action:'answer' as const,id:'ask',attempt,questionId:questionId!,text:'South'}
  await action(reply)
  assert.equal(await first,'South')
  const second = ask()
  await assert.rejects(action(reply,'other'),/changed/)
  await action({...reply,questionId:(await job('ask')).questionId!,text:'North'})
  assert.equal(await second,'North')
})
