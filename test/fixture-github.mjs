import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { buffer } from 'node:stream/consumers'
import { setTimeout as wait } from 'node:timers/promises'
import { zstdDecompressSync } from 'node:zlib'

// Both endpoints run on loopback inside the offline CLI's network namespace.
assert.equal(process.execPath,'/runtime/node')
assert.equal(process.argv[2],'/runtime/codex')
const token = process.env.SPACE_GITHUB_TOKEN
assert.ok(['github_pat_fixture','github_pat_expired'].includes(token))
const expired = token==='github_pat_expired'
let denied = false
assert.ok(!process.argv.join(' ').includes(token))
const tools = ['get_file_contents','list_commits','get_commit','push_files'].map(name=>({
  name,description:name,inputSchema:{type:'object'},annotations:{readOnlyHint:name!=='push_files'}
}))

function github({method,params}) {
  switch (method) {
    case 'initialize':
      return {protocolVersion:params.protocolVersion,serverInfo:{name:'github',version:'1.0'},capabilities:{tools:{}}}
    case 'tools/list': return {tools}
    case 'tools/call': {
      const args = params.arguments
      const text = {
        get_file_contents:'Offline maps',
        list_commits:args.page===1 ? '2025-02-04 Search' : '2025-01-03',
        get_commit:'[Start](https://github.com/demo/maps/commit/abc)'
      }[params.name]
      assert.ok(text)
      return {content:[{type:'text',text}]}
    }
  }
}

// Simulate the model through the real tool catalog and approval policy.
function respond({input,tools},emit) {
  function call(namespace,name,args,id=name) {
    assert.ok(tools.find(t=>t.name===namespace)?.tools.some(t=>t.name===name))
    emit({type:'function_call',name,namespace,id:'fc_'+id,call_id:id,arguments:JSON.stringify(args)})
  }
  const output = id => input.find(i=>i.call_id===id && i.type.endsWith('_output'))?.output.at(-1).text
  if (expired) assert.ok(denied && !tools.some(t=>t.name==='mcp__github'))
  if (!output('read')) {
    const repo = {owner:'demo',repo:'maps'}
    call('mcp__space','space',{action:'read',argsJson:JSON.stringify({path:'Project.md'})},'read')
    if (expired) return
    call('mcp__github','get_file_contents',{...repo,path:'README.md'})
    call('mcp__github','list_commits',{...repo,page:1,perPage:1},'latest')
    call('mcp__github','list_commits',{...repo,page:2,perPage:1},'first')
    call('mcp__github','get_commit',{...repo,sha:'abc'})
  } else if (!output('replace')) {
    const {ref,text} = JSON.parse(output('read'))
    const summary = expired ? 'Local change.\n' :
      output('get_file_contents')+'\n'+output('first')+' '+output('get_commit')+'\n'+output('latest')+'\n'
    call('mcp__space','space',{action:'replace',op:'update',requested:true,
      argsJson:JSON.stringify({...ref,from:{text:text+summary}})},'replace')
  } else {
    emit({type:'message',role:'assistant',id:'msg_done',phase:'final_answer',status:'completed',
      content:[{type:'output_text',text:'Updated Project.md.'}]})
  }
}

let round = 0
const server = createServer(async (req,res) => {
  if (req.method!=='POST') return res.writeHead(405).end()
  const body = await buffer(req)
  const text = (req.headers['content-encoding']==='zstd' ? zstdDecompressSync(body) : body).toString()
  const input = JSON.parse(text)
  if (req.url==='/mcp/readonly') {
    assert.equal(req.headers.authorization,'Bearer '+token)
    if (expired) {
      denied = true
      return res.writeHead(401).end()
    }
    // Let Space finish discovery first. A turn started as soon as the
    // private server is ready would miss GitHub on its first model call.
    if (input.method==='initialize') await wait(1100)
    if (input.id===undefined) return res.writeHead(202).end()
    const result = github(input)
    const reply = result ? {result} : {error:{code:-32601,message:'Method not found'}}
    return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({jsonrpc:'2.0',id:input.id,...reply}))
  }
  assert.equal(req.url,'/v1/responses')
  assert.ok(!text.includes(token) && !JSON.stringify(req.headers).includes(token))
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
  const local = 'http://127.0.0.1:'+server.address().port
  const args = process.argv.slice(3).map(arg=>arg.replace('https://api.githubcopilot.com/mcp/readonly',local+'/mcp/readonly'))
  const child = spawn(process.argv[2],[...args,'-c','model_provider="fixture"','-c','model="gpt-5.5"',
    '-c','model_providers.fixture={name="Local",base_url="'+local+'/v1",wire_api="responses"}'
  ],{stdio:'inherit'})
  child.on('exit',code=>process.exit(code ?? 1))
})
