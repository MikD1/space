#!/runtime/node
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { setTimeout as wait } from 'node:timers/promises'

const {mode,catalog,expected,core,github} = JSON.parse(readFileSync('/home/codex/auth.json','utf8'))
assert.equal(process.argv[2],'app-server')
assert.ok(process.argv.includes('--stdio'))
for (const key of ['shell_tool','unified_exec','plugins','apps','hooks','browser_use','computer_use']) {
  assert.equal(process.argv[process.argv.indexOf(key)-1],'--disable')
}
for (const key of ['view_image','image_generation','multi_agent','multi_agent_v2']) {
  assert.equal(process.argv[process.argv.indexOf(key)-1],'--enable')
}
for (const key of ['code_mode','code_mode_only']) {
  assert.equal(process.argv[process.argv.indexOf(key)-1],existsSync('/runtime/codex-code-mode-host') ? '--enable' : '--disable')
}
for (const option of ['web_search="live"','agents.max_depth=1','agents.max_threads=3']) assert.ok(process.argv.includes(option))
assert.equal(process.env.OPENAI_API_KEY,undefined)
const githubConfig = process.argv.find(arg => arg.startsWith('mcp_servers.github='))
assert.equal(!!githubConfig,!!github)
assert.equal(process.env.SPACE_GITHUB_TOKEN,github ? 'github_pat_test' : undefined)
assert.equal(process.env.MY_GITHUB_TOKEN,undefined)
assert.equal(process.argv.some(arg => /github_pat_test|MY_GITHUB_TOKEN|mcp_servers.unrelated/.test(arg)),false)
if (github) assert.ok(githubConfig.includes('enabled_tools=["list_commits"]'))
for (const path of ['/home/codex/config.toml','/bin/bash','/workspace','/scratch','/etc/passwd']) {
  assert.ok(!existsSync(path))
}

const threadId = 'thread', turnId = 'turn', itemId = 'message'
const send = message => console.log(JSON.stringify(message))
const notify = (method,params) => send({method,params:{threadId,turnId,...params}})
const sensitive = 'SENSITIVE_ACCOUNT_RESPONSE'
const entry = (model,displayName,isDefault,levels) => ({
  model,displayName,isDefault,hidden:false,description:sensitive,id:sensitive,
  defaultReasoningEffort:levels[0],
  supportedReasoningEfforts:levels.map(reasoningEffort => ({reasoningEffort,description:sensitive}))
})
const main = entry('alpha','Alpha',true,['medium','high'])
const quick = entry('beta','Beta',false,['low','max'])
let toolId = 0, mcp, responses
async function rpc(method,params={}) {
  const id = toolId++
  mcp.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')
  const {value} = await responses.next()
  const response = JSON.parse(value)
  assert.equal(response.id,id)
  return response
}

async function startTools() {
  const config = process.argv.find(arg => arg.startsWith('mcp_servers.space='))
  assert.ok(config.includes('omit_tools_from=["deferred","code_mode"]'))
  assert.ok(config.includes('enabled_tools=["space","run_script","exec_command","write_stdin","prepare_image"]'))
  assert.ok(!config.includes('default_tools_approval_mode'))
  const [,command,bridge] = config.match(/command="([^"]+)",args=\["([^"]+)"\]/)
  mcp = spawn(command,[bridge])
  responses = createInterface({input:mcp.stdout})[Symbol.asyncIterator]()
  assert.equal((await rpc('server/discover')).error.code,-32601)
  assert.equal((await rpc('initialize',{protocolVersion:'2025-06-18'})).result.protocolVersion,'2025-06-18')
  mcp.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n')
  const {result} = await rpc('tools/list')
  return Object.fromEntries(result.tools.map(tool => [tool.name,tool]))
}

const finish = (status,error) => notify('turn/completed',{turn:{id:turnId,status,error}})
async function run(steps) {
  notify('item/agentMessage/delta',{turnId:'old',delta:sensitive})
  notify('item/agentMessage/delta',{threadId:'other',delta:sensitive})
  let text = ''
  const delta = value => {
    text += value
    notify('item/agentMessage/delta',{itemId,delta:value})
  }
  for (const step of steps) {
    if ('wait' in step) await wait(step.wait)
    else if ('notify' in step) notify(step.notify,step.params)
    else if ('delta' in step) delta(step.delta)
    else if ('failure' in step) return finish('failed',{codexErrorInfo:step.failure,message:sensitive})
    else {
      const {expect,reply,script,args,...request} = step
      const name = script === undefined ? 'space' : 'run_script'
      const input = script === undefined ? {...request,argsJson:JSON.stringify(args)} : {script}
      notify('item/started',{item:{type:'mcpToolCall',tool:name,arguments:input}})
      const {result} = await rpc('tools/call',{name,arguments:input,_meta:{threadId}})
      const content = result.content[0].text
      if (expect !== undefined) assert.ok(content.includes(expect))
      if (reply) delta(content)
    }
  }
  if (text) notify('item/completed',{item:{id:itemId,type:'agentMessage',text}})
  finish('completed')
}

let initialized = false, listed = false, discovered = false
for await (const line of createInterface({input:process.stdin})) {
  assert.ok(!line.includes('github_pat_test'))
  const {method,id,params} = JSON.parse(line)
  const reply = result => send({id,result})
  switch (method) {
    case 'initialize':
      assert.equal(params.clientInfo.name,'space')
      reply({userAgent:'space/0.177.1 (offline fixture)'})
      break
    case 'initialized': initialized = true; break
    case 'account/read':
      assert.ok(initialized)
      if (mode === 'exit') process.exit(1)
      if (mode === 'expired') send({id,error:{message:'unauthorized '+sensitive}})
      else reply({account:mode === 'signed-out' ? null : {type:mode,email:sensitive}})
      break
    case 'model/list':
      assert.equal(params.includeHidden,false)
      assert.equal(mode,'chatgpt')
      if (catalog === 'empty') reply({data:[]})
      else if (catalog === 'loop') reply({data:[main],nextCursor:'loop'})
      else if (!params.cursor)
        reply({data:[main,{...quick,model:sensitive,hidden:true},{...quick,model:'malformed entry'}],nextCursor:'page2'})
      else {
        assert.equal(params.cursor,'page2')
        listed = true
        reply({data:[quick],nextCursor:null})
      }
      break
    case 'thread/start':
      assert.ok(listed)
      assert.equal(params.model,expected?.model ?? main.model)
      assert.ok(params.ephemeral && params.sandbox === 'read-only' && params.approvalPolicy === 'never')
      assert.equal(mode,'chatgpt')
      if (core) assert.equal(params.developerInstructions,core)
      assert.match(params.developerInstructions,/`space` function in the `mcp__space` namespace/)
      assert.match(params.developerInstructions,/`files`.*inventory:true.*`processed`.*revision/)
      assert.match(params.developerInstructions,/`create`.*`replace`.*`from`/)
      assert.match(params.developerInstructions,/scratch.*main agent.*`inputs`/)
      assert.match(params.developerInstructions,/live web search.*HTTPS Markdown link/)
      assert.match(params.developerInstructions,/network restriction applies to commands/)
      assert.match(params.developerInstructions,/mcp__github.*commit pages.*coverage and gaps/)
      assert.match(params.developerInstructions,/requested web attachments.*downloadAttachment.*direct public HTTPS URL/)
      assert.match(params.developerInstructions,/fork_turns:"none"/)
      reply({thread:{id:threadId,ephemeral:true},model:catalog==='mismatch' ? quick.model : params.model,
        modelProvider:'openai',approvalPolicy:'never',
        sandbox:{type:'readOnly',networkAccess:false}})
      break
    case 'mcpServerStatus/list':
      assert.equal(params.threadId,threadId)
      assert.equal(params.detail,'toolsAndAuthOnly')
      if (params.serverName==='github') {
        assert.ok(github && mcp)
        discovered = true
        if (github==='unavailable') send({id,error:{message:'unauthorized '+sensitive}})
        else reply({data:[{name:'github',tools:{list_commits:{}}}]})
      } else {
        assert.equal(params.serverName,'space')
        reply({data:[{name:'space',tools:await startTools()}]})
      }
      break
    case 'turn/start':
      assert.equal(discovered,!!github)
      assert.equal(params.threadId,threadId)
      assert.equal(params.effort,expected?.effort ?? main.defaultReasoningEffort)
      reply({turn:{id:turnId,status:'inProgress'}})
      run(JSON.parse(params.input[0].text).steps).catch(() => finish('failed',{message:'Fixture assertion'}))
      break
    case 'turn/interrupt':
      assert.deepEqual(params,{threadId,turnId})
      notify('item/agentMessage/delta',{itemId,delta:'too late'})
      reply({})
      finish('interrupted')
      break
    default: process.exit(1)
  }
}
