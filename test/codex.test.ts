import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { connect } from 'node:net'
import { once } from 'node:events'
import { Codex } from '../server/codex.ts'
import { appServer } from '../server/codex-sandbox.ts'
import type { AgentCall, Turn } from '../server/driver.ts'
import { privateTools } from '../server/mcp.ts'
import { executable, fixture } from './fixture.ts'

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
  const turn:Turn = {
    root,prompt,signal:controller.signal,
    progress:status => progress.push(status), delta:text => deltas.push(text),
    call:async request => {calls.push(request); return {prompt}}
  }
  return {controller,deltas,progress,calls,turn}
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
    ['usageLimitExceeded',/limit/],['responseStreamDisconnected',/network/],['unauthorized',/Sign in/]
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

test('stdio streams, reports tools, forwards only attempt-bound calls and redacts unsafe errors', async t => {
  const {root} = disposable(t)
  const {turn,deltas,calls,progress} = capture(root)
  const call = turn.call
  turn.call = async input => {
    if (input.action === 'save') throw Error('SENSITIVE_PROCESS_DIAGNOSTIC')
    if (input.action === 'patch') throw Object.assign(Error('Patch conflict near current text'),{name:'SpaceFeedback'})
    return call(input)
  }
  const action = {action:'actions',args:{}}
  const move = {action:'move',args:{path:'Plan.md'},op:'stable',requested:true}
  const group = {action:'undoGroup',args:{assignment:'past'},op:'undo'}
  const driver = fixture([
    {delta:'one'}, {...action,expect:'hello'}, {...move,expect:'hello'},
    {...action,args:{attempt:'other'},expect:'rejected'},
    {...action,args:{confirmed:true},expect:'rejected'},
    {...action,...{assignment:'other'},expect:'rejected'},
    {...group,expect:'hello'}, {...action,action:'patch',expect:'Patch conflict'},
    {...action,action:'save',expect:'rejected'}, {delta:'two'}
  ])
  await driver.connect(root)
  await driver.run(turn)
  assert.deepEqual(deltas,['one','two'])
  assert.deepEqual(calls,[action,move,group])
  assert.ok(progress.includes('Working in Space'))
})

test('script descendants read permitted materials, keep private scratch and cannot write originals', async t => {
  const {root,home} = disposable(t)
  for (const path of ['.space/changes','.space/pending','.space/chats','.space/assignments',
    '.space/raw','Nested/.git','.git']) {
    mkdirSync(join(root,path),{recursive:true})
    writeFileSync(join(root,path,'data'),path)
  }
  writeFileSync(join(root,'Note.md'),'original')
  for (const path of ['.space/tabs.md','.space/settings.md']) writeFileSync(join(root,path),'secret')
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
    'for file in .git/data Nested/.git/data .space/{pending,assignments,changes,chats}/data .space/{tabs,settings}.md external internal /home/codex/auth.json /runtime/space.sock /etc/passwd; do test ! -r "$file"; done',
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
  turn.delta = text => { delta(text); controller.abort() }
  await assert.rejects(fixture([
    {delta:'started'},{wait:60_000},{action:'actions',args:{}}
  ]).run(turn),/interrupted/)
  assert.deepEqual(deltas,['started'])
  assert.deepEqual(calls,[])

  const tools = await privateTools(root,{})
  t.after(() => tools.close())
  const socket = connect(tools.path)
  await once(socket,'connect')
  tools.activate(capture(root).turn)
  const closed = once(socket,'close')
  tools.revoke()
  await closed
  assert.ok(!existsSync(tools.path))
})

test('native CLI can start an offline signed-out thread and use both tools without a model turn',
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
    const child = appServer(root,tools.path,options)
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
    assert.deepEqual(Object.keys(list.data[0].tools).sort(),['run_script','space'])
    const invoke = async (tool:string,args:object) => request('mcpServer/tool/call',
      {threadId,server:'space',tool,arguments:args})
    const args = {action:'actions',argsJson:'{}'}
    assert.equal((await invoke('space',args)).isError,true)
    const {turn,calls} = capture(root)
    tools.activate(turn)
    const response = await invoke('space',args)
    assert.deepEqual(JSON.parse(response.content[0].text),{prompt:'hello'})
    assert.deepEqual(calls,[{action:'actions',args:{}}])
    const result = await invoke('run_script',{script:'pwd'})
    assert.equal(JSON.parse(result.content[0].text).stdout,'/workspace\n')
  })
