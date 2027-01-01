import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { script } from '../server/codex-sandbox.ts'
import { privateTools } from '../server/mcp.ts'
import { terminals } from '../server/terminal.ts'

function fixture(t:TestContext) {
  const dir = mkdtempSync('/tmp/space-terminal-test-')
  const root = join(dir,'notes'), home = join(dir,'home')
  for (const path of ['home','empty','scratch','notes','notes/.git','notes/.space/chats','notes/.space/raw'])
    mkdirSync(join(dir,path),{recursive:true})
  const controller = new AbortController()
  const options = {offline:{home}}
  const shell = terminals(root,dir,controller.signal,options)
  t.after(async () => {
    await shell.close()
    rmSync(dir,{recursive:true,force:true})
  })
  return {dir,root,home,controller,shell,run:(cmd:string) => script(root,dir,cmd,controller.signal,options)}
}

test('terminal reads materials offline and shares scratch only within the attempt', async t => {
  const {root,home,shell,run} = fixture(t)
  writeFileSync(join(home,'auth.json'),'fixture')
  for (const file of ['.git/config','.space/chats/log.md','.space/raw/Data.md','Note.md'])
    writeFileSync(join(root,file),'original')
  const result = await shell.exec({cmd:[
    'set -eu',
    'test "$PWD" = /workspace',
    'test "$HOME" = /scratch',
    'test -z "${OPENAI_API_KEY:-}${CODEX_HOME:-}${SSH_AUTH_SOCK:-}"',
    'test -r /sdk/README.md',
    'for file in .git/config .space/chats/log.md /home/codex/auth.json /runtime/space.sock; do test ! -r "$file"; done',
    'python3 -c "import socket; assert socket.if_nameindex() == [(1, \'lo\')]"',
    'if touch Note.md 2>/dev/null; then exit 1; fi',
    'cat .space/raw/Data.md > /scratch/result',
    'cat Note.md'
  ].join('\n')})
  assert.deepEqual(result,{code:0,stdout:'original',stderr:''})
  assert.equal(readFileSync(join(root,'Note.md'),'utf8'),'original')
  assert.equal((await run('cat /scratch/result')).stdout,'original')
  assert.equal((await fixture(t).shell.exec({cmd:'test ! -f /scratch/result'})).code,0)
})

test('a locked Incoming subtree is masked while other files remain readable',async t => {
  const {root,home,run} = fixture(t)
  const locked = join(root,'Incoming/locked')
  mkdirSync(locked,{recursive:true})
  writeFileSync(join(locked,'secret'),'unavailable')
  writeFileSync(join(root,'Incoming/sibling'),'ok')
  try {
    for (const mode of [0,0o100,0o400]) {
      chmodSync(locked,mode)
      const tools = await privateTools(root,{offline:{home}})
      try {
        const command = 'set -eu\ntest -d Incoming/locked\ntest ! -w Incoming/locked\ntest ! -e Incoming/locked/secret\ncat Incoming/sibling'
        assert.deepEqual(await run(command),{code:0,stdout:'ok',stderr:''})
      } finally { await tools.close() }
    }
  } finally { chmodSync(locked,0o700) }
  assert.equal(readFileSync(join(locked,'secret'),'utf8'),'unavailable')
  symlinkSync('.',join(locked,'.git'))
  await assert.rejects(privateTools(root,{offline:{home}}),/isolation failed/)
})

test('terminal drains each stream once, preserves split UTF-8 and accepts interactive input and EOF',
  {timeout:5000}, async t => {
    const {shell} = fixture(t)
    const cmd = "printf '\\342\\202'; echo ready >&2; read -r line; printf '\\254%s' \"$line\"; cat; exit 7"
    const first = await shell.exec({cmd,yield_time_ms:0})
    const {session_id} = first
    assert.ok(session_id)
    let output = first
    while (!output.stderr) {
      assert.equal(output.code,null)
      assert.equal(output.stdout,'')
      output = await shell.write({session_id,yield_time_ms:20})
    }
    assert.deepEqual(output,{session_id,code:null,stdout:'',stderr:'ready\n'})
    const result = await shell.write({session_id,chars:'10\nleft over',eof:true})
    assert.deepEqual(result,{code:7,stdout:'€10left over',stderr:''})
    await assert.rejects(shell.write({session_id}),/finished/)
  })

test('terminal output limits apply across polls and launch failures stay private', {timeout:5000}, async t => {
  const {dir,root,home,shell} = fixture(t)
  const cmd = 'head -c 300000 /dev/zero; read -r next; head -c 300000 /dev/zero'
  let output = await shell.exec({cmd,yield_time_ms:10})
  const {session_id} = output
  let bytes = output.stdout.length
  while (bytes < 300000) {
    output = await shell.write({session_id,yield_time_ms:20})
    bytes += output.stdout.length
  }
  await assert.rejects(shell.write({session_id,chars:'go\n'}),/512 KiB/)
  const missing = terminals(root,dir,t.signal,{offline:{home,bwrap:join(dir,'private-path')}})
  await assert.rejects(missing.exec({cmd:'true'}),{name:'Disconnected',message:/^Codex isolation failed/})
  await missing.close()
})

test('terminal sessions are bounded, attempt-local and revoked during a pending call', {timeout:5000}, async t => {
  const {shell,controller} = fixture(t)
  const hold = {cmd:'cat',yield_time_ms:0}
  const {session_id} = await shell.exec(hold)
  await assert.rejects(fixture(t).shell.write({session_id}),/Unknown/)
  await Promise.all([shell.exec(hold),shell.exec(hold),shell.exec(hold)])
  await assert.rejects(shell.exec(hold),/Four terminal sessions/)
  const pending = shell.write({session_id,yield_time_ms:30_000})
  await assert.rejects(shell.write({session_id,chars:'text'}),/Wait/)
  controller.abort()
  await assert.rejects(pending,/ended/)
  await assert.rejects(shell.exec(hold),/ended/)
  await assert.rejects(shell.write({session_id}),/ended/)
  await shell.close()
})
