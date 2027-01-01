import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { buffer } from 'node:stream/consumers'
import { zstdDecompressSync } from 'node:zlib'

// Run in the CLI's private network namespace. Parent and child requests
// can arrive in either order. Advance each from its own tool results.
if (process.execPath!=='/runtime/node' || process.argv[2]!=='/runtime/codex') throw Error('Expected the offline CLI sandbox')

function respond({input,tools},emit) {
  const child = input.some(i => i.type==='agent_message' && i.recipient==='/root/probe')
  const output = id => input.find(i => i.call_id===id && i.type.endsWith('_output'))?.output
  const has = (namespace,name) => tools.find(t => t.name===namespace)?.tools.some(t => t.name===name) ?? false
  function call(namespace,name,args,id=name) {
    const available = namespace ? has(namespace,name) : tools.some(t => t.name===name)
    if (available) emit({type:'function_call',name,namespace,id:'fc_'+id,call_id:id,arguments:JSON.stringify(args)})
  }
  const json = id => output(id)?.find(c => c.text?.startsWith('{'))?.text
  const prompt = () => JSON.parse(input.findLast(i => i.role==='user').content[0].text)
  const live = tools.some(t => t.type==='web_search' && t.external_web_access===true && !t.indexed_web_access)
  const spawn = has('collaboration','spawn_agent')
  const directShell = tools.some(t => ['exec_command','write_stdin','shell','shell_command'].includes(t.name))
  const policy = input.filter(i => i.role==='developer').flatMap(i => i.content.map(c => c.text)).join('\n')
  const report = {
    live,spawn,directShell,readOnly:policy.includes('read-only'),never:policy.includes('Approval policy is currently never')
  }
  if (child) {
    if (!output('exec_command') && has('mcp__space','exec_command'))
      return call('mcp__space','exec_command',{cmd:'pwd',yield_time_ms:5000})
    if (!output('child-create'))
      return call('mcp__space','space',{action:'create',op:'child-create',requested:true,
        argsJson:JSON.stringify({path:'Forbidden.md',from:{text:'From the helper'}})},'child-create')
    report.create = output('child-create')
  } else if (!output('space') && has('mcp__space','space')) {
    // The local provider simulates the server-side result only when requested.
    if (live) emit({type:'web_search_call',id:'ws_1',status:'completed',action:{type:'search',query:'test'}})
    call('mcp__space','space',{action:'read',argsJson:JSON.stringify({path:'Signal.md'})})
    call('mcp__space','run_script',{script:'test ! -w /workspace && cat /workspace/Signal.md'})
    call('mcp__space','prepare_image',prompt().image)
    return
  } else if (prompt().script && !output('invalid')) {
    return call(undefined,'view_image',JSON.parse(json('prepare_image')),'invalid')
  } else if (prompt().script && !output('preview')) {
    return call('mcp__space','run_script',{script:prompt().script},'preview')
  } else if (prompt().script && !output('selected')) {
    const [rev,path] = JSON.parse(json('preview')).stdout.trim().split(/\s+/)
    return call('mcp__space','prepare_image',{path,rev},'selected')
  } else if (!output('code') && !output('view_image')) {
    const prepared = json('selected') ?? json('prepare_image')
    if (!prepared) return
    if (tools.some(t => t.name==='exec'))
      return emit({type:'custom_tool_call',name:'exec',id:'ctc_1',call_id:'code',
        input:'text([6 * 7, typeof process, typeof fetch, ALL_TOOLS.map(t => t.name)]);image(await tools.view_image('+prepared+'))'})
    return call(undefined,'view_image',JSON.parse(prepared))
  } else if (spawn && !output('spawn_agent')) {
    return call('collaboration','spawn_agent',{task_name:'probe',message:'Check the terminal directory.',fork_turns:'none'})
  } else if (spawn && !output('wait_agent') && !input.some(i => i.type==='agent_message')) {
    return call('collaboration','wait_agent',{timeout_ms:10000})
  }
  if (!child) report.invalid = output('invalid')
  if (!child) report.view = output('code') ?? output('view_image')
  emit({type:'message',role:'assistant',id:child?'msg_probe':'msg_parent',phase:'final_answer',status:'completed',
    content:[{type:'output_text',text:JSON.stringify(report)}]})
}

let round = 0
const server = createServer(async (req,res) => {
  if (req.method !== 'POST' || req.url !== '/v1/responses') return res.writeHead(404).end()
  const body = await buffer(req)
  const input = JSON.parse((req.headers['content-encoding']==='zstd' ? zstdDecompressSync(body) : body).toString())
  const response = {id:'resp_'+(++round),output:[]}
  res.writeHead(200,{'Content-Type':'text/event-stream'})
  const send = event => res.write('data: '+JSON.stringify(event)+'\n\n')
  send({type:'response.created',response})
  respond(input,item => {
    const output_index = response.output.length
    send({type:'response.output_item.added',output_index,item})
    send({type:'response.output_item.done',output_index,item})
    response.output.push(item)
  })
  send({type:'response.completed',response})
  res.end()
})
server.listen(0,'127.0.0.1',() => {
  const endpoint = 'http://127.0.0.1:'+server.address().port+'/v1'
  const child = spawn(process.argv[2],[...process.argv.slice(3),
    '-c','model_provider="fixture"','-c','model="gpt-5.5"',
    '-c','model_providers.fixture={name="Local",base_url="'+endpoint+'",wire_api="responses"}'
  ],{stdio:'inherit'})
  child.on('exit',code => process.exit(code ?? 1))
})
