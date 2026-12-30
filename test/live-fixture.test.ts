import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { fixture, fixtureChoice } from './fixture.ts'
import { smoke, webLookup } from './live.ts'

test('a web lookup needs both a search attempt in this turn and a release link',async()=>{
  const event = {notify:'item/completed',params:{item:{type:'webSearch',id:'s'}}}
  const answer = {delta:'Release [post](https://nodejs.org/en/blog/release/v26.13.0)'}
  await webLookup(fixture([event,answer]))
  await assert.rejects(webLookup(fixture([{...event,params:{...event.params,threadId:'other'}},answer])),/No web search attempt/)
  await assert.rejects(webLookup(fixture([event,{delta:'[Source](https://nodejs.org.example.invalid)'}])),/Expected a release link/)
})

test('the live entry point refuses an inexact opt-in before connecting',()=>{
  const file = fileURLToPath(new URL('./live.ts',import.meta.url))
  const result = spawnSync(process.execPath,[file],{
    env:{SPACE_LIVE_CODEX:'true',PATH:'',HOME:'/nonexistent'},encoding:'utf8'
  })
  assert.equal(result.status,1)
  assert.match(result.stderr,/Live check disabled.*SPACE_LIVE_CODEX=1/)
  assert.equal(result.stdout,'')
})

// Echo the actual MCP result. The model fixture has no copy of the marker.
const read = {action:'read',args:{path:'Signal.md'},reply:true}
test('offline smoke fixture streams a private read, interrupts and reconnects in a disposable workspace',async()=>{
  const driver = fixture([
    {action:'actions',args:{},expect:'read'},read,{delta:' The note was read.'},
    {action:'ask',args:{question:'Continue?'}}
  ])
  const sessions:string[] = []
  await smoke({
    async connect(root) {
      sessions.push(root)
      return driver.connect(root)
    },
    run(turn) {
      assert.deepEqual(turn.codex,fixtureChoice)
      return driver.run(turn)
    }
  })
  assert.equal(sessions.length,2)
  assert.equal(sessions[0],sessions[1])
  assert.equal(existsSync(sessions[0]),false)
})

test('offline smoke fails without real stream or interrupt evidence',async()=>{
  for (const omitted of ['stream','interrupted'] as const) {
    const driver = fixture([read,{wait:omitted==='stream'?0:60_000}])
    await assert.rejects(smoke({
      connect:driver.connect,
      run:turn=>driver.run({...turn,observed:event=>{
        if (event!==omitted) turn.observed?.(event)
      }})
    }),omitted==='stream'?/No genuine stream/:/Missing CLI interruption/)
  }
})

test('offline smoke reports missing reads, login errors and timeouts without revealing model or account data',async()=>{
  await assert.rejects(smoke(fixture([{delta:'SENSITIVE_ACCOUNT_RESPONSE'}])),/^Error: The private read tool did not return the expected note\.$/)
  await assert.rejects(smoke(fixture([],'expired')),/^Error: Connection failed\. Check the CLI, bubblewrap, network and ChatGPT sign-in\.$/)
  let folder = ''
  await assert.rejects(smoke(fixture(turn=>{
    folder = turn.root
    return [{wait:60_000}]
  }),100),/Waiting for the streamed marker timed out/)
  assert.ok(folder)
  assert.equal(existsSync(folder),false)
})
