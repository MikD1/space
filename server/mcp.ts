import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Socket } from 'node:net'
import { once } from 'node:events'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { z } from 'zod'
import type { Turn } from './driver.ts'
import { Disconnected, isolation, script, type Options } from './codex-sandbox.ts'

const space = z.strictObject({
  action:z.string().min(1),
  argsJson:z.string().describe('JSON object encoded as a string. Use "{}" for no arguments.'),
  op:z.string().min(1).max(96).optional().describe('Stable operation ID required for a mutation. Reuse on retry.'),
  requested:z.boolean().optional().describe('True only for a change the user explicitly requested.')
})
const runScript = z.strictObject({script:z.string().min(1)})
const tools = [{
  name:'space',
  description:'Call Space. Start with action "actions" and argsJson "{}" for the catalog. For ask supply {question}, for patch {base,patch}, for batch {items:[{action,args,op}]}. Never claim or submit approval.',
  inputSchema:z.toJSONSchema(space,{target:'draft-7'})
},{
  name:'run_script',
  description:'Run Bash in /workspace (read-only materials). Python 3, Node, rg, local view SDK at /sdk. Use /scratch for files between commands in this attempt. No network. 30 seconds, 512 KiB output.',
  inputSchema:z.toJSONSchema(runScript,{target:'draft-7'})
}]

function argumentsForSpace(input:unknown) {
  const {argsJson,...request} = space.parse(input)
  const args = z.record(z.string(),z.unknown()).parse(JSON.parse(argsJson))
  if ((Object.hasOwn(args,'assignment') && !['undoGroup','redoGroup'].includes(request.action)) ||
      ['attempt','assignmentId','attemptId','confirmed','confirmation','actor','origin']
      .some(key => Object.hasOwn(args,key))) throw Error()
  return {...request,args}
}

export async function privateTools(root:string,options:Options) {
  const sockets = new Set<Socket>()
  const controller = new AbortController()
  let turn:Turn|undefined
  let dir:string
  try {
    dir = mkdtempSync('/tmp/space-codex-')
  } catch { throw new Disconnected(isolation) }
  const path = join(dir,'space.sock')
  const run = (source:string) => script(root,dir,source,controller.signal,options)

  async function tool(input:{name?:unknown,arguments?:unknown}) {
    if (!turn || turn.signal.aborted || controller.signal.aborted) throw Error()
    if (input.name === 'run_script') {
      const {script} = runScript.parse(input.arguments)
      return run(script)
    }
    if (input.name !== 'space') throw Error()
    return turn.call(argumentsForSpace(input.arguments))
  }

  async function handle(socket:Socket,line:string) {
    const {id,method,params} = JSON.parse(line)
    if (id === undefined) return
    const reply = (data:object) => {
      if (!socket.destroyed) socket.write(JSON.stringify({jsonrpc:'2.0',id,...data})+'\n')
    }
    switch (method) {
      case 'initialize':
        reply({result:{protocolVersion:'2025-06-18',serverInfo:{name:'space',version:'1.0'},capabilities:{tools:{}}}})
        break
      case 'ping': reply({result:{}}); break
      case 'tools/list': reply({result:{tools}}); break
      case 'resources/list': reply({result:{resources:[]}}); break
      case 'resources/templates/list': reply({result:{resourceTemplates:[]}}); break
      case 'tools/call':
        try {
          const value = await tool(params)
          reply({result:{content:[{type:'text',text:JSON.stringify(value ?? null)}]}})
        } catch (e) {
          const text = e instanceof Disconnected || e instanceof Error && e.name === 'SpaceFeedback'
            ? e.message : 'Space rejected the tool call. Check the arguments and current state.'
          reply({result:{isError:true,content:[{type:'text',text}]}})
        }
        break
      default:
        // Includes server/discover. Codex then negotiates standard MCP initialize.
        reply({error:{code:-32601,message:'Method not found'}})
    }
  }

  const server = createServer(socket => {
    sockets.add(socket)
    socket.on('close',() => sockets.delete(socket))
    socket.on('error',() => socket.destroy())
    const lines = createInterface({input:socket})
    lines.on('error',() => socket.destroy())
    lines.on('line',line => void handle(socket,line).catch(() => socket.destroy()))
  })
  function revoke() {
    turn = undefined
    controller.abort()
    server.close()
    for (const socket of sockets) socket.destroy()
  }
  function close() {
    revoke()
    rmSync(dir,{recursive:true,force:true})
  }
  try {
    mkdirSync(join(dir,'empty'))
    mkdirSync(join(dir,'scratch'))
    server.listen(path)
    await once(server,'listening')
    if ((await run('test -d /sdk && test -w /scratch && ! test -w /workspace')).code) throw Error()
    return {path,activate:(active:Turn) => { turn = active },revoke,close}
  } catch {
    close()
    throw new Disconnected(isolation)
  }
}
