import type { AgentCall, Driver } from './driver.ts'
import type { Workspace } from './workspace.ts'
import type { Job, Chat } from '../shared/agent.ts'
export type Invocation = {
  job:Job, window:string,
  ask:(question:string)=>Promise<string>,
  confirm:(request:{token:string,targets:import('../shared/model.ts').Entry[],references:string[]})=>Promise<boolean>,
  chat:(id:string)=>Chat,
  pin:(path:string|null)=>void
}
export type Hooks = {
  workspace:Workspace, driver:Driver,
  activate:(assignment:string,attempt:string,window:string)=>()=>void,
  invoke:(request:AgentCall,invocation:Invocation)=>Promise<unknown>,
  instructions:()=>string,
  notify:()=>void
}
