import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { connect } from 'node:net'
import { once } from 'node:events'
import { Codex } from '../server/codex.ts'
import { appServer } from '../server/codex-sandbox.ts'
import type { AgentCall, AgentItem, Turn } from '../server/driver.ts'
import { privateTools } from '../server/mcp.ts'
import { executable, fixture, fixtureChoice } from './fixture.ts'

function disposable(t:TestContext) {
  const dir = mkdtempSync('/tmp/space-codex-test-')
  const root = join(dir,'notes'), home = join(dir,'empty')
  for (const folder of [root,home,join(root,'.space'),join(root,'.git')]) mkdirSync(folder)
  t.after(() => rmSync(dir,{recursive:true,force:true}))
  return {root,home}
}

function capture(root:string,prompt='hello') {
  const controller = new AbortController()
  const deltas:string[] = [], progress:string[] = [], calls:AgentCall[] = []
  const completed:(AgentItem & {text:string})[] = []
  const turn:Turn = {
    root,prompt,signal:controller.signal,codex:fixtureChoice,
    progress:status => progress.push(status), delta:text => deltas.push(text),
    completed:(text,item) => completed.push({...item,text}),
    call:async request => {calls.push(request); return {prompt}}
  }
  return {controller,deltas,completed,progress,calls,turn}
}

test('absent CLI, unavailable isolation, expired login and API keys all fail closed', async t => {
  const {root,home} = disposable(t)
  const missing = join(home,'missing')
  await assert.rejects(new Codex({offline:{home,executable:missing}}).connect(root),/Install the native Codex/)
  await assert.rejects(new Codex({offline:{home,bwrap:missing,executable}}).connect(root),/isolation/)
  for (const [mode,message] of [
    ['apiKey',/API-key billing is disabled/],['signed-out',/Sign in/],['expired',/Sign in/],['exit',/stopped unexpectedly/]
  ] as const) {
    await assert.rejects(fixture([],mode).connect(root),(error:Error) => {
      assert.equal(error.name,'Disconnected')
      assert.match(error.message,message)
      assert.doesNotMatch(error.message,/SENSITIVE|auth.json/)
      return true
    })
  }
  for (const [failure,message] of [
    ['usageLimitExceeded',/limit/],['responseStreamDisconnected',/network/],['unauthorized',/Sign in/],
    ['invalid_image',/model.*image size.*script preview/],['image_size_limit_exceeded',/compatible script preview/],
    ['image_rate_limit_exceeded',/usage limit/]
  ] as const) {
    const {turn,deltas} = capture(root)
    await assert.rejects(fixture([{delta:'partial'},{failure}]).run(turn),(error:Error) => {
      assert.match(error.message,message)
      assert.doesNotMatch(error.message,/SENSITIVE/)
      return true
    })
    assert.deepEqual(deltas,['partial'])
  }
})

test('model discovery pages through visible entries and each turn checks its model and effort', async t => {
  const {root,home} = disposable(t)
  const driver = new Codex({offline:{home,executable}})
  const choice = {model:'beta',effort:'max'}
  const configure = (catalog?:string,expected?:typeof choice) =>
    writeFileSync(join(home,'auth.json'),JSON.stringify({mode:'chatgpt',catalog,expected}))
  configure(undefined,choice)
  assert.deepEqual(await driver.connect(root),[
    {model:'alpha',displayName:'Alpha',isDefault:true,defaultEffort:'medium',efforts:['medium','high']},
    {model:'beta',displayName:'Beta',isDefault:false,defaultEffort:'low',efforts:['low','max']}
  ])
  const {turn,deltas} = capture(root,JSON.stringify({steps:[{delta:'selected'}]}))
  await driver.run({...turn,codex:choice})
  assert.deepEqual(deltas,['selected'])
  for (const codex of [{model:'gone',effort:'low'},{model:'beta',effort:'medium'}])
    await assert.rejects(driver.run({...turn,codex}),/model or reasoning level is unavailable/)
  configure('mismatch')
  await assert.rejects(driver.run(turn),/model or reasoning level is unavailable/)
  for (const catalog of ['loop','empty']) {
    configure(catalog)
    await assert.rejects(driver.connect(root),/could not list available models/)
  }
  assert.deepEqual(deltas,['selected'])
})

test('completed items keep their ID with or without preceding deltas',async t => {
  const {root} = disposable(t)
  const {turn,deltas,completed} = capture(root)
  const final = {notify:'item/completed',params:{
    item:{type:'agentMessage',id:'answer',text:'Done.',phase:'final_answer'}
  }}
  await fixture([
    {delta:'Checking…'},
    {notify:'item/completed',params:{item:{type:'agentMessage',id:'message',text:'Checked.'}}},
    final,final
  ]).run(turn)
  assert.deepEqual(deltas,['Checking…'])
  assert.deepEqual(completed,[
    {id:'message',text:'Checked.',phase:undefined},
    {id:'answer',text:'Done.',phase:'final_answer'}
  ])
})

test('stdio streams, reports tools, forwards only attempt-bound calls and redacts unsafe errors', async t => {
  const {root} = disposable(t)
  const {turn,deltas,calls,progress} = capture(root)
  const call = turn.call
  turn.call = async input => {
    if (input.action === 'create') throw Error('SENSITIVE_PROCESS_DIAGNOSTIC')
    if (input.action === 'patch') throw Object.assign(Error('Patch conflict near current text'),{name:'SpaceFeedback'})
    return call(input)
  }
  const action = {action:'actions',args:{}}
  const move = {action:'move',args:{path:'Plan.md'},op:'stable',requested:true}
  const image = {action:'downloadAttachment',args:{url:'https://example.invalid/art',name:'Poster.png'},op:'poster',requested:true}
  const group = {action:'undoGroup',args:{assignment:'past'},op:'undo'}
  const driver = fixture([
    {delta:'one'}, {...action,expect:'hello'}, {...move,expect:'hello'}, {...image,expect:'hello'},
    {...action,args:{attempt:'other'},expect:'rejected'},
    {...action,args:{scratchRoot:'/tmp'},expect:'rejected'},
    {...action,args:{confirmed:true},expect:'rejected'},
    {...action,...{assignment:'other'},expect:'rejected'},
    {...group,expect:'hello'}, {...action,action:'patch',expect:'Patch conflict'},
    {...action,action:'create',expect:'rejected'}, {delta:'two'}
  ])
  await driver.connect(root)
  await driver.run(turn)
  assert.deepEqual(deltas,['one','two'])
  assert.deepEqual(calls,[action,move,image,group])
  assert.ok(progress.includes('Working in Space'))
  assert.ok(progress.includes('Downloading attachment'))
  assert.ok(!progress.join(' ').includes(image.args.url))
})

test('only attempts with the current GitHub entry receive the selected credentials and tools', async t => {
  const {root,home} = disposable(t)
  const profile = join(home,'config.toml')
  const entry = [
    '[mcp_servers.unrelated]', 'command="other"',
    '[mcp_servers.github]', 'url="https://api.githubcopilot.com/mcp/readonly"',
    'bearer_token_env_var="MY_GITHUB_TOKEN"', 'enabled_tools=["list_commits","push_files"]'
  ].join('\n')
  const expectGitHub = (github:boolean|'unavailable') =>
    writeFileSync(join(home,'auth.json'),JSON.stringify({mode:'chatgpt',github}))
  const githubEnv = {MY_GITHUB_TOKEN:'github_pat_test',OPENAI_API_KEY:'unrelated'}
  const driver = new Codex({offline:{home,executable,githubEnv}})
  writeFileSync(profile,entry)
  expectGitHub(false)
  await driver.connect(root)
  expectGitHub(true)
  const {turn,progress,deltas} = capture(root,JSON.stringify({steps:[
    {notify:'item/started',params:{item:{type:'mcpToolCall',server:'github',tool:'list_commits'}}},
    {script:'test -z "${SPACE_GITHUB_TOKEN:-}${MY_GITHUB_TOKEN:-}" && echo isolated',expect:'isolated'},
    {delta:'Read the project.'}
  ]}))
  await driver.run(turn)
  assert.ok(progress.includes('Reading GitHub'))
  assert.deepEqual(deltas,['Read the project.'])
  const ordinary = capture(root,JSON.stringify({steps:[{delta:'Still connected.'}]}))
  expectGitHub('unavailable')
  await driver.run(ordinary.turn)
  expectGitHub(false)
  for (const config of [entry+'\nenabled=false','invalid toml','']) {
    writeFileSync(profile,config)
    await driver.run(ordinary.turn)
  }
  assert.deepEqual(ordinary.deltas,Array(4).fill('Still connected.'))
})

test('script descendants read permitted materials, keep private scratch and cannot write originals', async t => {
  const {root,home} = disposable(t)
  for (const path of ['.space/pending','.space/chats','.space/assignments',
    '.space/raw','Nested/.git','.git']) {
    mkdirSync(join(root,path),{recursive:true})
    writeFileSync(join(root,path,'data'),path)
  }
  writeFileSync(join(root,'Note.md'),'original')
  for (const path of ['.space/tabs.json','.space/settings.json']) writeFileSync(join(root,path),'secret')
  writeFileSync(join(home,'auth.json'),'sensitive')
  symlinkSync(join(home,'auth.json'),join(root,'external'))
  symlinkSync('.space/pending/data',join(root,'internal'))
  linkSync(join(home,'auth.json'),join(root,'hardlink'))
  const {turn,deltas} = capture(root)
  const script = [
    'set -eu',
    'test "$(cat Note.md)" = original',
    'test "$(cat .space/raw/data)" = .space/raw',
    'test -f /sdk/README.md',
    'test -z "${OPENAI_API_KEY:-}${CODEX_HOME:-}${SSH_AUTH_SOCK:-}"',
    'for file in .git/data Nested/.git/data .space/{pending,assignments,chats}/data .space/{tabs,settings}.json external internal /home/codex/auth.json /runtime/space.sock /etc/passwd; do test ! -r "$file"; done',
    'test ! -s hardlink',
    'if bash -c "echo hacked > Note.md" 2>/dev/null; then exit 1; fi',
    'if touch .space/new 2>/dev/null; then exit 1; fi',
    'python3 -c "import socket; assert len(socket.if_nameindex()) == 1"',
    'node -e "require(\'fs\').writeFileSync(\'/scratch/result\',\'kept\')"',
    'echo passed'
  ].join('\n')
  await fixture([
    {script,reply:true},{script:'cat /scratch/result',reply:true},
    {script:'head -c 600000 /dev/zero',expect:'512 KiB'},
    {script:'mkdir /scratch/private; touch /scratch/private/file; chmod 000 /scratch/private',expect:'"code":0'}
  ]).run(turn)
  assert.deepEqual(deltas.map(text => JSON.parse(text)),[
    {code:0,stdout:'passed\n',stderr:''},{code:0,stdout:'kept',stderr:''}
  ])
  assert.equal(readFileSync(join(root,'Note.md'),'utf8'),'original')
  assert.ok(!existsSync(join(root,'.space/new')))
})

test('concurrent attempts cannot share calls, script files or streamed output', async t => {
  const {root} = disposable(t)
  const driver = fixture(({prompt}) => [
    {script:'echo '+prompt+' > /scratch/attempt'},
    {action:'actions',args:{prompt},expect:prompt},
    {wait:60},{script:'cat /scratch/attempt',reply:true},{delta:prompt}
  ])
  const runs = ['first','second'].map(prompt => capture(root,prompt))
  await Promise.all(runs.map(run => driver.run(run.turn)))
  for (const {deltas,turn,calls} of runs) {
    assert.equal(JSON.parse(deltas[0]).stdout,turn.prompt+'\n')
    assert.deepEqual(deltas.slice(1),[turn.prompt])
    assert.deepEqual(calls,[{action:'actions',args:{prompt:turn.prompt}}])
  }
})

test('abort interrupts a streaming turn and closes its socket before late calls', {timeout:5000}, async t => {
  const {root} = disposable(t)
  const {turn,deltas,controller,calls} = capture(root)
  const delta = turn.delta
  turn.delta = (text,item) => { delta(text,item); controller.abort() }
  await assert.rejects(fixture([
    {delta:'started'},{wait:60_000},{action:'actions',args:{}}
  ]).run(turn),/interrupted/)
  assert.deepEqual(deltas,['started'])
  assert.deepEqual(calls,[])

  const tools = await privateTools(root,{})
  t.after(() => tools.close())
  const socket = connect(tools.path)
  await once(socket,'connect')
  tools.activate(capture(root).turn,'main')
  const closed = once(socket,'close')
  tools.revoke()
  await closed
  assert.ok(!existsSync(tools.path))
})

test('only CLI metadata for the active main thread authorizes Space edits or user interaction',async t => {
  const {root,home} = disposable(t)
  const tools = await privateTools(root,{offline:{home}})
  t.after(() => tools.close())
  const {turn,calls} = capture(root)
  tools.activate(turn,'main')
  const socket = connect(tools.path)
  const replies = createInterface({input:socket})[Symbol.asyncIterator]()
  let id = 0
  async function invoke(threadId:string|undefined,action:string,extra={}) {
    const params = {
      name:'space',_meta:threadId ? {threadId} : undefined,
      arguments:{action,argsJson:'{}',...extra}
    }
    socket.write(JSON.stringify({id:++id,method:'tools/call',params})+'\n')
    return JSON.parse((await replies.next()).value!).result
  }
  for (const thread of ['child',undefined]) {
    for (const action of ['create','replace','move','patch','cleanupIncoming','downloadAttachment','delete','batch','ask','pin','chatModel','setModel','command','invokeView','processed']) {
      const reply = await invoke(thread,action)
      assert.equal(reply.isError,true)
      assert.match(reply.content[0].text,/main thread/)
    }
    assert.equal((await invoke(thread,'create',{_meta:{threadId:'main'}})).isError,true)
  }
  assert.equal((await invoke('child','read')).isError,undefined)
  assert.equal((await invoke('child','stat')).isError,undefined)
  assert.equal((await invoke('main','create')).isError,undefined)
  assert.deepEqual(calls.map(call => call.action),['read','stat','create'])
})

test('native CLI can start a signed-out thread, list private tools and run commands offline',
  {timeout:15_000}, async t => {
    if (!process.env.PATH?.split(':').some(dir => existsSync(join(dir,'codex')))) {
      t.skip('Native Codex CLI unavailable')
      return
    }
    const {root,home} = disposable(t)
    const options = {offline:{home}}
    await assert.rejects(new Codex(options).connect(root),/Sign in with ChatGPT/)
    const tools = await privateTools(root,options)
    t.after(() => tools.close())
    const {child} = appServer(root,tools.path,options)
    t.after(() => {child.kill('SIGKILL')})
    const replies = createInterface({input:child.stdout})[Symbol.asyncIterator]()
    let id = 0
    async function request(method:string,params:object) {
      child.stdin.write(JSON.stringify({id:++id,method,params})+'\n')
      for (;;) {
        const {value} = await replies.next()
        assert.ok(value)
        const reply = JSON.parse(value)
        if (reply.id !== id) continue
        assert.equal(reply.error,undefined)
        return reply.result
      }
    }
    await request('initialize',{clientInfo:{name:'space',version:'1.0.0'}})
    child.stdin.write('{"method":"initialized","params":{}}\n')
    assert.equal((await request('account/read',{refreshToken:false})).account,null)
    const thread = await request('thread/start',{
      cwd:'/space',ephemeral:true,sandbox:'read-only',approvalPolicy:'never',approvalsReviewer:'user'
    })
    assert.equal(thread.thread.ephemeral,true)
    assert.deepEqual(thread.sandbox,{type:'readOnly',networkAccess:false})
    const threadId = thread.thread.id
    const list = await request('mcpServerStatus/list',{threadId,serverName:'space'})
    assert.deepEqual(Object.keys(list.data[0].tools).sort(),['exec_command','prepare_image','run_script','space','write_stdin'])
    const {space,prepare_image} = list.data[0].tools
    const {op,requested} = space.inputSchema.properties
    assert.ok(op.description.includes('^[A-Za-z0-9_-]{1,96}$'))
    assert.match(op.description,/retry.*same mutation/)
    assert.match(requested.description,/explicitly requested/)
    assert.match(prepare_image.description,/returned path.*view_image/)
    assert.match(prepare_image.inputSchema.properties.path.description,/\/scratch/)
    assert.match(prepare_image.inputSchema.properties.rev.description,/sha256sum/)
    const invoke = async (tool:string,args:object) => request('mcpServer/tool/call',
      {threadId,server:'space',tool,arguments:args})
    const args = {action:'actions',argsJson:'{}'}
    assert.equal((await invoke('space',args)).isError,true)
    const {turn,calls} = capture(root)
    tools.activate(turn,threadId)
    const response = await invoke('space',args)
    assert.deepEqual(JSON.parse(response.content[0].text),{prompt:'hello'})
    assert.deepEqual(calls,[{action:'actions',args:{}}])
    const result = await invoke('run_script',{script:'pwd'})
    assert.equal(JSON.parse(result.content[0].text).stdout,'/workspace\n')
    const command = await invoke('exec_command',{cmd:'read -r word && echo "$word"',yield_time_ms:0})
    const {session_id} = JSON.parse(command.content[0].text)
    assert.ok(session_id)
    const input = await invoke('write_stdin',{session_id,chars:'Hello\n',eof:true})
    assert.deepEqual(JSON.parse(input.content[0].text),{code:0,stdout:'Hello\n',stderr:''})
  })
