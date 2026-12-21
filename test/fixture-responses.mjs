import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { buffer } from 'node:stream/consumers'
import { zstdDecompressSync } from 'node:zlib'

// Run in the CLI's private network namespace. The first response requests
// both advertised tools. The next response ends the turn.
if (process.execPath!=='/runtime/node' || process.argv[2]!=='/runtime/codex') throw Error('Expected the offline CLI sandbox')
const calls = [
  ['space',{action:'read',argsJson:JSON.stringify({path:'Signal.md'})}],
  ['run_script',{script:'test ! -w /workspace && cat /workspace/Signal.md'}]
]
let round = 0
const server = createServer(async (req,res) => {
  if (req.method !== 'POST' || req.url !== '/v1/responses') return res.writeHead(404).end()
  const body = await buffer(req)
  const input = JSON.parse((req.headers['content-encoding']==='zstd' ? zstdDecompressSync(body) : body).toString())
  const response = {id:'resp_'+(++round),output:[]}
  res.writeHead(200,{'Content-Type':'text/event-stream'})
  const send = event => res.write('data: '+JSON.stringify(event)+'\n\n')
  send({type:'response.created',response})
  if (round === 1) {
    const namespace = input.tools.find(tool => tool.name==='mcp__space')
    for (const [name,args] of calls) {
      if (!namespace?.tools.some(tool => tool.name===name)) continue
      const item = {type:'function_call',name,namespace:namespace.name,id:'fc_'+name,
        call_id:'call_'+name,arguments:JSON.stringify(args)}
      const output_index = response.output.length
      send({type:'response.output_item.added',output_index,item})
      send({type:'response.output_item.done',output_index,item})
      response.output.push(item)
    }
  }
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
