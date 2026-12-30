import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import type { TestContext } from 'node:test'
import type { Driver, Turn } from '../server/driver.ts'
import type { AgentRequest, AgentState, Chat } from '../shared/agent.ts'
import { start } from '../server/http.ts'
import { connectFixture } from './fixture.ts'

// Hold a model turn open so tests can drive the same capability passed to MCP.
export function controller() {
  let turn!:Turn
  const driver:Driver = {
    connect:connectFixture,
    async run(value) {
      turn = value
      await once(turn.signal,'abort')
    }
  }
  return {driver,get turn(){ return turn }}
}

export function helpers(app:Awaited<ReturnType<typeof start>>,window:()=>string) {
  const agent = (request:AgentRequest) => app.execute(window(),'agent',request) as Promise<AgentState>
  const chat = (conversation:string) => app.execute(window(),'agent',{action:'chat',conversation}) as Promise<Chat>
  const job = async (id:string) => (await agent({action:'status'})).jobs.find(job => job.id === id)!
  async function send(id:string,conversation?:string) {
    await agent({action:'connect'})
    return agent({action:'send',id,conversation,text:'Read the workspace',context:{timezone:'UTC'}})
  }
  return {agent,chat,send,job}
}

export async function local(t:TestContext,files:Record<string,string|Buffer> = {},download?:Parameters<typeof start>[3]) {
  const root = mkdtempSync(join(tmpdir(),'space-tools-'))
  const put = (path:string,body:string|Buffer) => {
    mkdirSync(dirname(join(root,path)),{recursive:true})
    writeFileSync(join(root,path),body)
  }
  for (const [path,body] of Object.entries(files)) put(path,body)
  const control = controller()
  const app = await start(root,0,control.driver,download)
  t.after(async () => {await app.close(); rmSync(root,{recursive:true,force:true})})
  const call = (action:string,args:Record<string,unknown>={},op?:string) => control.turn.call({action,args,op})
  return {root,put,app,control,call,...helpers(app,()=>'local')}
}
