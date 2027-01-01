import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { createServer, type Socket } from 'node:net'
import { once } from 'node:events'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { z } from 'zod'
import type { Turn } from './driver.ts'
import { Disconnected, isolation, script, type Options } from './codex-sandbox.ts'
import { execArgs, terminals, writeArgs } from './terminal.ts'
import { imageArgs, imageCopies } from './agent-images.ts'

const space = z.strictObject({
  action:z.string().min(1),
  argsJson:z.string().describe('JSON object encoded as a string, "{}" for no arguments.'),
  op:z.string().min(1).max(96).optional().describe('When requiresOperationId is true, use a unique ID matching ^[A-Za-z0-9_-]{1,96}$. Reuse it only to retry the same mutation. IDs can travel in Git. Use neutral IDs like select-1.'),
  requested:z.boolean().optional().describe('True for a change the user explicitly requested. For cleanupIncoming an applicable skill can also instruct cleanup.')
})
const runScript = z.strictObject({script:z.string().min(1)})
// Allow only non-mutating data requests from delegated threads. A batch can
// contain writes, and even a window command can change the user's state.
const delegatedReads = new Set([
  'actions','snapshot','sources','files','references','detail','stat','read','attachment',
  'search','links','csv','csvLinks','tasks','views','resolveView','readView','example','loadSource','transcript','document'
])
const tools = [{
  name:'space',
  description:'Call a Space action with JSON-encoded arguments. For "actions", argsJson {} lists available actions and {"names":["read","search"]} returns their argument schemas.',
  inputSchema:z.toJSONSchema(space,{target:'draft-7'})
},{
  name:'run_script',
  description:'Run offline Bash in /workspace (read-only). Python 3, Node, rg, local view SDK at /sdk. /scratch persists within this attempt. Each command has 30 seconds, 512 KiB per output stream, 256 MiB per file written. Read large inputs in ranges.',
  inputSchema:z.toJSONSchema(runScript,{target:'draft-7'})
},{
  name:'exec_command',
  description:'Run Bash in /workspace with offline, read-only materials and writable /scratch. Active commands return a session_id for write_stdin. Pipes only. 30 seconds, 512 KiB per output stream, 256 MiB per file written.',
  inputSchema:z.toJSONSchema(execArgs,{target:'draft-7'})
},{
  name:'write_stdin',
  description:'Poll or send input to a running Space command. Returns new output. A missing session_id means it exited.',
  inputSchema:z.toJSONSchema(writeArgs,{target:'draft-7'})
},{
  name:'prepare_image',
  description:'Copy one current workspace or /scratch file privately. Pass the returned path to view_image. If the CLI or model cannot display it, report the issue and try a compatible script preview. Use read with as=bytes for the original bytes.',
  inputSchema:z.toJSONSchema(imageArgs,{target:'draft-7'})
}]

function argumentsForSpace(input:unknown) {
  const {argsJson,...request} = space.parse(input)
  const args = z.record(z.string(),z.unknown()).parse(JSON.parse(argsJson))
  if ((Object.hasOwn(args,'assignment') && !['undoGroup','redoGroup'].includes(request.action)) ||
      ['scratchRoot','attempt','assignmentId','attemptId','confirmed','confirmation','actor','origin']
      .some(key => Object.hasOwn(args,key))) throw Error()
  return {...request,args}
}

// A script may leave an inaccessible directory in scratch. After every
// sandbox exits, restore owner access to directories without following links.
function remove(dir:string) {
  function restore(path:string) {
    chmodSync(path,0o700)
    for (const entry of readdirSync(path,{withFileTypes:true}))
      if (entry.isDirectory()) restore(join(path,entry.name))
  }
  try { rmSync(dir,{recursive:true,force:true}) }
  catch {
    try { restore(dir); rmSync(dir,{recursive:true,force:true}) }
    catch { throw new Disconnected('Could not clean up temporary Codex files. Check permissions in /tmp.') }
  }
}

export async function privateTools(root:string,options:Options) {
  const sockets = new Set<Socket>()
  const pending = new Set<Promise<unknown>>()
  const controller = new AbortController()
  let turn:Turn|undefined
  let mainThread:string
  let dir:string
  try {
    dir = mkdtempSync('/tmp/space-codex-')
  } catch { throw new Disconnected(isolation) }
  const path = join(dir,'space.sock')
  const terminal = terminals(root,dir,controller.signal,options)
  const prepare = imageCopies(dir,controller.signal)
  async function track<T>(task:Promise<T>) {
    pending.add(task)
    try { return await task } finally { pending.delete(task) }
  }
  const run = (source:string) => track(script(root,dir,source,controller.signal,options))

  async function tool(input:{name?:unknown,arguments?:unknown,_meta?:{threadId?:unknown}}) {
    if (!turn || turn.signal.aborted || controller.signal.aborted) throw Error()
    if (input.name === 'exec_command') return terminal.exec(input.arguments)
    if (input.name === 'write_stdin') return terminal.write(input.arguments)
    if (input.name === 'prepare_image') return track(prepare(turn,input.arguments))
    if (input.name === 'run_script') {
      const {script} = runScript.parse(input.arguments)
      return run(script)
    }
    if (input.name !== 'space') throw Error()
    const request = argumentsForSpace(input.arguments)
    // The pinned CLI sets _meta on the MCP envelope, outside model arguments.
    // Unidentified calls receive the same limited access as child threads.
    if (input._meta?.threadId !== mainThread && !delegatedReads.has(request.action))
      throw Object.assign(Error('Only the main thread can perform this action. Return your findings to it.'),{name:'SpaceFeedback'})
    return turn.call(request,{root:join(dir,'scratch'),signal:controller.signal})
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
          const active = turn
          const value = await tool(params)
          if (['run_script','exec_command','write_stdin'].includes(params.name)) active?.observed?.(params.name)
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
  async function close() {
    revoke()
    await terminal.close()
    await Promise.allSettled(pending)
    remove(dir)
  }
  try {
    mkdirSync(join(dir,'empty'))
    mkdirSync(join(dir,'scratch'))
    mkdirSync(join(dir,'images'))
    server.listen(path)
    await once(server,'listening')
    if ((await run('test -d /sdk && test -w /scratch && ! test -w /workspace')).code) throw Error()
    return {path,activate:(active:Turn,threadId:string) => {
      if (!threadId || active.root !== root || turn || controller.signal.aborted) throw Error()
      mainThread = threadId
      turn = active
    },revoke,close}
  } catch {
    await close()
    throw new Disconnected(isolation)
  }
}
