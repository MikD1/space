import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { appServer } from '../server/codex-sandbox.ts'
import { privateTools } from '../server/mcp.ts'
import { Workspace } from '../server/workspace.ts'
import { fixtureChoice } from './fixture.ts'

for (const [title,token] of [
  ['reads GitHub history and saves an undoable project note','github_pat_fixture'],
  ['edits a local note when GitHub rejects the token','github_pat_expired']
]) test('offline native Codex '+title, {timeout:15_000}, async t => {
  const expired = token==='github_pat_expired'
  if (!process.env.PATH?.split(':').some(dir => existsSync(join(dir,'codex')))) {
    t.skip('Native Codex CLI unavailable')
    return
  }
  const dir = mkdtempSync('/tmp/space-github-')
  t.after(() => rmSync(dir,{recursive:true,force:true}))
  const home = join(dir,'codex'), root = join(dir,'notes')
  mkdirSync(root)
  mkdirSync(home)
  const original = '# Project\nMy own notes.\n'
  writeFileSync(join(root,'Project.md'),original)
  writeFileSync(join(home,'config.toml'),[
    '[mcp_servers.github]',
    'url = "https://api.githubcopilot.com/mcp/readonly"',
    'bearer_token_env_var = "GITHUB_PAT_TOKEN"'
  ].join('\n'))
  const provider = fileURLToPath(new URL('./fixture-github.mjs',import.meta.url))
  const githubEnv = {GITHUB_PAT_TOKEN:token}
  const options = {offline:{home,provider,githubEnv}}
  const workspace = new Workspace(root)
  const tools = await privateTools(root,options)
  t.after(() => tools.close())
  const {child,githubEnabled} = appServer(root,tools.path,options,true)
  assert.ok(githubEnabled)
  t.after(() => {child.kill('SIGKILL')})
  assert.ok(!child.spawnargs.join(' ').includes(githubEnv.GITHUB_PAT_TOKEN))
  const replies = createInterface({input:child.stdout})[Symbol.asyncIterator]()
  let id = 0
  async function next() {
    const {value} = await replies.next()
    assert.ok(value,'CLI closed before completing the turn')
    assert.ok(!value.includes(githubEnv.GITHUB_PAT_TOKEN))
    const reply = JSON.parse(value)
    assert.ok(!reply.method || reply.id===undefined,'Unexpected client request '+reply.method)
    return reply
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
  const status = (serverName:string) => request('mcpServerStatus/list',{threadId,serverName,detail:'toolsAndAuthOnly'})
  const space = await status('space')
  assert.ok(space.data[0]?.tools.space)
  const github = await status('github')
  assert.equal(github.data[0]?.name,'github')
  assert.deepEqual(Object.keys(github.data[0].tools).sort(),expired ? [] : ['get_commit','get_file_contents','list_commits'])
  const prompt = expired ? 'Add local notes to Project.md.' : 'Summarize demo/maps and its history in Project.md.'
  const actor = {window:'test',assignment:'project',attempt:'first'}
  tools.activate({
    root,prompt,codex:fixtureChoice,signal:t.signal,progress:()=>{},delta:()=>{},completed:()=>{},
    call:async ({action,args,op}) => {
      assert.ok(action==='read' || action==='replace')
      return workspace.execute(action,args,op,actor)
    }
  },threadId)
  await request('turn/start',{threadId,input:[{type:'text',text:prompt}]})
  const reads:string[] = []
  for (;;) {
    const {method,params} = await next()
    if (method==='turn/completed') {
      assert.equal(params.turn.status,'completed')
      break
    }
    if (method==='item/completed' && params.item.type==='mcpToolCall') {
      assert.equal(params.item.status,'completed',params.item.tool)
      if (params.item.server==='github') reads.push(params.item.tool)
    }
  }
  assert.deepEqual(reads.sort(),expired ? [] : ['get_commit','get_file_contents','list_commits','list_commits'])
  const update = expired ? 'Local change.\n' :
    'Offline maps\n2025-01-03 [Start](https://github.com/demo/maps/commit/abc)\n2025-02-04 Search\n'
  assert.equal(workspace.store.read('Project.md')?.toString(),original+update)
  const rows = workspace.history.rows().filter(row=>row.assignment==='project')
  assert.equal(rows.length,1)
  workspace.execute('undo',{id:rows[0].id},'revert',{window:'test'})
  assert.equal(workspace.store.read('Project.md')?.toString(),original)
})
