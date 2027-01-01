import assert from 'node:assert/strict'
import { channel } from 'node:diagnostics_channel'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import test from 'node:test'
import { coreInstructions, workspaceGuidance } from '../server/guidance.ts'
import { start } from '../server/http.ts'
import { privateTools } from '../server/mcp.ts'
import { helpers, local } from './control.ts'
import { fixture } from './fixture.ts'

const rules = '.space/instructions.md'
const skill = (name:string) => '.space/skills/'+name+'/SKILL.md'
const meetings = skill('meetings')
const receipts = skill('receipts')

test('measure shipped guidance separately from the request and on-demand reads',async t => {
  const {root,send,control,call} = await local(t)
  await send('meter','test')
  const tools = await privateTools(root,{})
  t.after(() => tools.close())
  const socket = connect(tools.path)
  t.after(() => {socket.destroy()})
  const replies = createInterface({input:socket})[Symbol.asyncIterator]()
  socket.write('{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n')
  const {result} = JSON.parse((await replies.next()).value!)

  const core = coreInstructions()
  const sdk = readFileSync(new URL('../sdk/README.md',import.meta.url),'utf8')
  const catalog = await call('actions') as {name:string}[]
  const names = catalog.map(item => item.name)
  const schemas = await call('actions',{names})
  const bytes = (value:unknown) => Buffer.byteLength(JSON.stringify(value))
  const request = control.turn.prompt
  for (const text of [core,sdk]) {
    const opening = text.trim().split('\n')[0]
    assert.ok(opening && !request.includes(opening) && !JSON.stringify(result.tools).includes(opening))
  }
  assert.ok(!request.includes('requiresOperationId'))
  assert.ok(!core.includes('Space view API'))
  assert.ok(!catalog.some(item => 'args' in item))
  t.diagnostic('UTF-8 bytes '+JSON.stringify({
    core:Buffer.byteLength(core),tools:bytes(result.tools),request:Buffer.byteLength(request),
    catalog:bytes(catalog),allSchemas:bytes(schemas),command:bytes(await call('actions',{names:['command']})),
    sdk:Buffer.byteLength(sdk)
  }))
})

test('a fresh workspace has no personal guidance or installed workflows in either mode',async t => {
  const {send,app,control,put} = await local(t,{'AGENTS.md':'unrelated instructions','Plans.md':'Ordinary note'})
  for (const mode of ['search','chat']) {
    await send(mode,mode === 'chat' ? 'conversation' : undefined)
    const request = JSON.parse(control.turn.prompt)
    assert.equal(request.mode,mode)
    assert.equal(request.retry,false)
    assert.equal(request.instructions,undefined)
    assert.deepEqual(request.skills,[])
    assert.doesNotMatch(control.turn.prompt,/unrelated instructions|Ordinary note|Working in Space|Space view API/)
    assert.equal(app.workspace.store.read('.space/skills'),null)
    if (mode === 'search') {
      assert.equal(app.workspace.store.read(rules),null)
      put(rules,' \r\n')
    }
  }
})

test('personal guidance is separate from the catalog and skill bodies stay on demand',async t => {
  const body = '---\r\ndescription: When sorting receipts\r\n---\r\n# Receipts\nPRIVATE STEP'
  const {send,control,call} = await local(t,{
    [rules]:'Use ISO dates.',
    [receipts]:body,
    [meetings]:'# Project meetings\n\nPRIVATE STEP',
    [skill('bare')]:'PRIVATE STEP',
    [skill('long')]:'# '+'z'.repeat(250)+'\nPRIVATE STEP',
    [skill('partial')]:'---\ndescription: PRIVATE STEP\n\n',
    [skill('extra/deep')]:'# PRIVATE STEP',
    '.space/skills/bare/helper.md':'PRIVATE STEP',
    '.space/skills/wrong/skill.md':'# PRIVATE STEP',
    'skills/ordinary/SKILL.md':'# PRIVATE STEP'
  })
  await send('lookup')
  const {instructions,skills} = JSON.parse(control.turn.prompt)
  assert.deepEqual(instructions,{path:rules,text:'Use ISO dates.'})
  assert.deepEqual(skills,[
    {name:'bare',path:skill('bare')},
    {name:'long',path:skill('long'),description:'z'.repeat(240)},
    {name:'meetings',path:meetings,description:'Project meetings'},
    {name:'partial',path:skill('partial')},
    {name:'receipts',path:receipts,description:'When sorting receipts'}
  ])
  assert.doesNotMatch(control.turn.prompt,/PRIVATE STEP|requiresOperationId|Space view API/)
  const file = await call('read',{path:receipts}) as {text:string}
  assert.equal(file.text,body)
})

test('an invalid preferences file reports the path, and a repaired file works on Retry',async t => {
  const {send,control,agent,job,put,app} = await local(t,{[rules]:Buffer.from([255])})
  for (const invalid of ['x'.repeat(65537),'nul\0',Buffer.from([255])]) {
    put(rules,invalid)
    assert.throws(() => workspaceGuidance(app.workspace.store),/instructions.md.*64 KiB/)
  }
  await send('check')
  const {attempt,status,progress} = await job('check')
  assert.equal(status,'failed')
  assert.match(progress,/instructions.md/)
  put(rules,'Verify sources.')
  await agent({action:'retry',id:'check',attempt})
  const request = JSON.parse(control.turn.prompt)
  assert.equal(request.retry,true)
  assert.equal(request.instructions.text,'Verify sources.')
})

test('owner edits, follow-up, revision checks and undo feed the next attempt in the same workspace only',async t => {
  const first = await local(t,{[rules]:'First preference'})
  const other = await local(t)
  const {agent,app,control,job,call,put} = first
  await first.send('setup','personal')
  const add = '*** Begin Patch\n*** Add File: '+meetings+'\n+# Meetings\n+List decisions.\n*** End Patch'
  await call('patch',{base:'absent',patch:add},'remember')
  const {attempt} = await job('setup')
  await agent({action:'stop',id:'setup',attempt})
  put(rules,'New preference')
  await agent({action:'retry',id:'setup',attempt})
  const retry = JSON.parse(control.turn.prompt)
  assert.equal(retry.retry,true)
  assert.equal(retry.messages[0].text,'Read the workspace')
  assert.equal(retry.instructions.text,'New preference')
  assert.equal(retry.completed[0].op,'remember')
  assert.deepEqual(retry.skills,[{name:'meetings',path:meetings,description:'Meetings'}])
  const file = await call('read',{path:meetings}) as {ref:{rev:string}}
  const patch = '*** Begin Patch\n*** Update File: '+meetings+'\n@@\n-# Meetings\n+# Meeting owners\n List decisions.\n*** End Patch'
  const change = await call('patch',{base:file.ref.rev,patch},'revise') as {change:{id:string}}
  await assert.rejects(call('patch',{base:file.ref.rev,patch},'stale'))
  await agent({action:'stop',id:'setup',attempt:(await job('setup')).attempt})
  await first.send('followup','personal')
  assert.deepEqual(JSON.parse(control.turn.prompt).skills,[{name:'meetings',path:meetings,description:'Meeting owners'}])
  await app.execute('local','undo',{id:change.change.id},'reverse')
  await first.send('check')
  assert.equal(JSON.parse(control.turn.prompt).skills[0].description,'Meetings')
  await other.send('separate')
  assert.deepEqual(JSON.parse(other.control.turn.prompt).skills,[])
  assert.doesNotMatch(other.control.turn.prompt,/New preference|Meetings/)
})

test('the offline CLI gets the exact core and can load a skill, selected schemas and SDK on demand',async t => {
  const root = mkdtempSync(join(tmpdir(),'space-guidance-'))
  mkdirSync(join(root,'.space/skills/meetings'),{recursive:true})
  writeFileSync(join(root,rules),'PRIVATE RULE')
  writeFileSync(join(root,meetings),'# Meeting notes\nPRIVATE STEP')
  const events:unknown[] = []
  const trace = channel('space.context')
  const record = (event:unknown) => {events.push(event)}
  trace.subscribe(record)
  t.after(() => { trace.unsubscribe(record) })
  const driver = fixture(turn => {
    const request = JSON.parse(turn.prompt)
    assert.equal(request.instructions.text,'PRIVATE RULE')
    assert.doesNotMatch(turn.prompt,/PRIVATE STEP|Working in Space|Space view API/)
    return [
      {action:'actions',args:{names:['read']},expect:'properties'},
      {action:'batch',args:{items:[{action:'read',args:{path:request.skills[0].path}}]},expect:'PRIVATE STEP'},
      {script:'head -1 /sdk/README.md',expect:'Space view API 1'},
      {delta:'Verified.'}
    ]
  })
  const app = await start(root,0,driver)
  t.after(async () => {await app.close(); rmSync(root,{recursive:true,force:true})})
  const {send,job} = helpers(app,()=>'local')
  await send('observe')
  await t.waitFor(async () => assert.equal((await job('observe')).status,'done'))
  const {attempt} = await job('observe')
  assert.deepEqual(events,[
    {assignment:'observe',attempt,mode:'search',retry:false,core:'guidance/instructions.md',
      instructions:rules,skills:[meetings],messages:1,completed:0,processed:0},
    {attempt,action:'actions',names:['read']},{attempt,action:'read',path:meetings},
    {attempt,action:'batch'},{attempt,tool:'run_script'}
  ])
})
