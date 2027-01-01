import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { appServer } from '../server/codex-sandbox.ts'
import { privateTools } from '../server/mcp.ts'
import { rev } from '../server/store.ts'
import { Workspace } from '../server/workspace.ts'
import { fixtureChoice } from './fixture.ts'

// Direct mcpServer/tool/call bypasses the approval checks on model calls.
for (const mode of ['Code Mode','standalone CLI']) test(
  'offline native turn with live search configured, private tools and a subagent using '+mode,
  {timeout:15_000}, async t => {
  const cli = process.env.PATH?.split(':').map(dir => join(dir,'codex')).find(file => existsSync(file))
  if (!cli) {
    t.skip('Native Codex CLI unavailable')
    return
  }
  if (mode==='Code Mode' && !existsSync(join(dirname(realpathSync(cli)),'codex-code-mode-host'))) {
    t.skip('Code Mode host unavailable')
    return
  }
  const dir = mkdtempSync('/tmp/space-native-')
  t.after(() => rmSync(dir,{recursive:true,force:true}))
  const root = join(dir,'notes'), home = join(dir,'empty'), marker = randomUUID()
  mkdirSync(root)
  mkdirSync(home)
  writeFileSync(join(root,'Signal.md'),marker)
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC','base64')
  const preview = mode==='standalone CLI'
  const original = preview ? Buffer.concat([Buffer.from('raw:'),png]) : png
  const path = preview ? 'Incoming/Original.xyz' : 'Pixel.png'
  if (preview) mkdirSync(join(root,'Incoming'))
  writeFileSync(join(root,path),original)
  const workspace = new Workspace(root)
  const provider = fileURLToPath(new URL('./fixture-responses.mjs',import.meta.url))
  // A standalone installation can have the CLI without the sibling Code Mode host.
  const executable = mode==='standalone CLI' ? join(dir,'codex') : undefined
  if (executable) symlinkSync(realpathSync(cli),executable)
  const options = {offline:{home,provider,executable}}
  const tools = await privateTools(root,options)
  t.after(() => tools.close())
  const signedIn = join(dir,'signed-in')
  mkdirSync(signedIn)
  writeFileSync(join(signedIn,'auth.json'),'fixture')
  assert.throws(() => appServer(root,tools.path,{offline:{home:signedIn,provider}}),/isolation/)
  const {child} = appServer(root,tools.path,options)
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
  const {thread,sandbox,approvalPolicy} = await request('thread/start',{
    cwd:'/space',ephemeral:true,sandbox:'read-only',approvalPolicy:'never',approvalsReviewer:'user'
  })
  assert.deepEqual(sandbox,{type:'readOnly',networkAccess:false})
  assert.equal(approvalPolicy,'never')
  const threadId = thread.id
  await request('mcpServerStatus/list',{threadId,serverName:'space'})
  const script = preview ? 'tail -c +5 Incoming/Original.xyz > /scratch/preview.png && sha256sum /scratch/preview.png' : undefined
  const image = {path,rev:workspace.store.revision(path)}
  const prompt = JSON.stringify({text:'Read Signal.md and delegate pwd.',image,script})
  tools.activate({
    root,prompt,codex:fixtureChoice,signal:t.signal,progress:()=>{},delta:()=>{},completed:()=>{},
    call:async ({action,args,op}) => {
      assert.ok(action==='read' || action==='create')
      return workspace.execute(action,args,op,{window:'fixture'})
    }
  },threadId)
  await request('turn/start',{threadId,input:[{type:'text',text:prompt}]})
  const results = new Map<string,unknown>()
  const reports = new Map<string,unknown>()
  let probe:string|undefined, searched = false, viewed:string|undefined
  let childDenied = false
  for (;;) {
    const {method,params} = await next()
    if (method==='turn/completed') {
      assert.equal(params.turn.status,'completed')
      if (params.threadId===threadId) break
      continue
    }
    if (method!=='item/completed') continue
    const {item} = params
    if (item.type==='subAgentActivity' && item.kind==='started') probe = item.agentThreadId
    if (item.type==='agentMessage') reports.set(params.threadId,JSON.parse(item.text))
    if (item.type==='webSearch' && item.action?.type==='search') searched = true
    if (item.type==='imageView') viewed = item.path
    if (item.type!=='mcpToolCall') continue
    const {server,tool,status,result} = item
    assert.equal(server,'space')
    if (params.threadId===probe && tool==='space') {
      assert.equal(item.arguments.action,'create')
      assert.equal(status,'failed')
      childDenied = true
      continue
    }
    assert.equal(params.threadId,tool==='exec_command' ? probe : threadId)
    assert.equal(status,'completed',tool)
    const key = item.arguments.script && item.arguments.script===script ? 'preview' : tool
    results.set(key,JSON.parse(result.content[0].text))
  }
  assert.partialDeepStrictEqual(results.get('space'),{text:marker})
  assert.deepEqual(results.get('run_script'),{code:0,stdout:marker,stderr:''})
  assert.deepEqual(results.get('exec_command'),{code:0,stdout:'/workspace\n',stderr:''})
  assert.equal(searched,true)
  assert.ok(probe && probe!==threadId)
  const policy = {live:true,directShell:false,readOnly:true,never:true}
  const helper = reports.get(probe) as {create:unknown}
  assert.partialDeepStrictEqual(helper,{...policy,spawn:false})
  assert.equal(childDenied,true)
  assert.match(JSON.stringify(helper.create),/main thread/i)
  assert.equal(workspace.store.read('Forbidden.md'),null)
  const parent = reports.get(threadId) as {invalid?:unknown,view:{type:string,text?:string,image_url?:string}[]}
  assert.partialDeepStrictEqual(parent,{...policy,spawn:true})
  if (preview) {
    assert.match(JSON.stringify(parent.invalid),/unsupported|invalid|could not|unable/i)
    assert.deepEqual(results.get('preview'),{code:0,stdout:rev(png)+'  /scratch/preview.png\n',stderr:''})
    const data = workspace.execute('read',{...image,as:'bytes'},undefined,{window:'fixture'})
    assert.partialDeepStrictEqual(data,{base64:original.toString('base64')})
    assert.equal(workspace.store.read('preview.png'),null)
    assert.equal(workspace.store.git(['ls-files','--','Incoming']).length,0)
    assert.equal(workspace.store.git(['status','--porcelain']).length,0)
    assert.equal(workspace.store.git(['log','--format=%H']).toString().trim().split('\n').length,1)
  }
  assert.equal(viewed,'/space/images/'+rev(png)+'.png')
  assert.deepEqual(results.get('prepare_image'),{path:viewed})
  assert.ok(parent.view.some(c => c.type==='input_image' && c.image_url==='data:image/png;base64,'+png.toString('base64')))
  if (mode==='Code Mode') {
    const calculation = parent.view.find(c => c.text?.startsWith('['))?.text
    assert.ok(calculation)
    const [answer,processType,fetchType,nested] = JSON.parse(calculation)
    assert.deepEqual([answer,processType,fetchType],[42,'undefined','undefined'])
    assert.ok(nested.includes('view_image'))
    assert.ok(!nested.includes('exec_command') && !nested.includes('write_stdin'))
  }
})
