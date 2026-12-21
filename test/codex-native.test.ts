import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { appServer } from '../server/codex-sandbox.ts'
import { privateTools } from '../server/mcp.ts'
import { Workspace } from '../server/workspace.ts'

// Direct mcpServer/tool/call bypasses the approval checks on model calls.
test('native CLI executes both private tools in an offline model turn', {timeout:15_000}, async t => {
  if (!process.env.PATH?.split(':').some(dir => existsSync(join(dir,'codex')))) {
    t.skip('Native Codex CLI unavailable')
    return
  }
  const dir = mkdtempSync('/tmp/space-native-')
  t.after(() => rmSync(dir,{recursive:true,force:true}))
  const root = join(dir,'notes'), home = join(dir,'empty'), marker = randomUUID()
  mkdirSync(root)
  mkdirSync(home)
  writeFileSync(join(root,'Signal.md'),marker)
  const workspace = new Workspace(root)
  const provider = fileURLToPath(new URL('./fixture-responses.mjs',import.meta.url))
  const options = {offline:{home,provider}}
  const tools = await privateTools(root,options)
  t.after(() => tools.close())
  const signedIn = join(dir,'signed-in')
  mkdirSync(signedIn)
  writeFileSync(join(signedIn,'auth.json'),'fixture')
  assert.throws(() => appServer(root,tools.path,{offline:{home:signedIn,provider}}),/isolation/)
  const child = appServer(root,tools.path,options)
  t.after(() => {child.kill('SIGKILL')})

  const replies = createInterface({input:child.stdout})[Symbol.asyncIterator]()
  let id = 0
  async function next() {
    const {value} = await replies.next()
    assert.ok(value,'CLI closed before completing the turn')
    const message = JSON.parse(value)
    assert.ok(!message.method || message.id===undefined,'Unexpected client request '+message.method)
    return message
  }
  async function request(method:string,params:object) {
    child.stdin.write(JSON.stringify({id:++id,method,params})+'\n')
    for (;;) {
      const reply = await next()
      if (reply.id !== id) continue
      assert.equal(reply.error,undefined)
      return reply.result
    }
  }
  await request('initialize',{clientInfo:{name:'space',version:'1.0.0'}})
  child.stdin.write('{"method":"initialized","params":{}}\n')
  assert.equal((await request('account/read',{refreshToken:false})).account,null)
  const {thread} = await request('thread/start',{
    cwd:'/space',ephemeral:true,sandbox:'read-only',approvalPolicy:'never',approvalsReviewer:'user'
  })
  const threadId = thread.id
  await request('mcpServerStatus/list',{threadId,serverName:'space'})
  const prompt = 'Read Signal.md through Space and the isolated script.'
  tools.activate({
    root,prompt,signal:t.signal,progress:()=>{},delta:()=>{},
    call:async ({action,args}) => {
      assert.equal(action,'read')
      return workspace.execute(action,args,undefined,{window:'fixture'})
    }
  })
  await request('turn/start',{threadId,input:[{type:'text',text:prompt}]})
  const results = new Map<string,unknown>()
  for (;;) {
    const {method,params} = await next()
    if (method==='turn/completed') {
      assert.equal(params.turn.status,'completed')
      break
    }
    if (method!=='item/completed' || params.item.type!=='mcpToolCall') continue
    const {server,tool,status,result} = params.item
    assert.equal(server,'space')
    assert.equal(status,'completed',tool)
    results.set(tool,JSON.parse(result.content[0].text))
  }
  assert.partialDeepStrictEqual(results.get('space'),{text:marker})
  assert.deepEqual(results.get('run_script'),{code:0,stdout:marker,stderr:''})
})
