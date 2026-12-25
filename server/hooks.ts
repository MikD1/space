import type { AgentCall, Driver } from './driver.ts'
import type { Workspace } from './workspace.ts'
import type { Job, Chat } from '../shared/agent.ts'
import type { ModelChoice } from '../shared/models.ts'
export type Invocation = {
  job:Job, window:string,
  ask:(question:string)=>Promise<string>,
  confirm:(request:{token:string,targets:import('../shared/model.ts').Entry[],references:string[]})=>Promise<boolean>,
  chat:(id:string)=>Chat,
  chatModel:(previous:ModelChoice|null,choice:ModelChoice|null)=>void,
  pin:(path:string|null)=>void
}
export type Hooks = {
  workspace:Workspace, driver:Driver,
  activate:(assignment:string,attempt:string,window:string)=>()=>void,
  invoke:(request:AgentCall,invocation:Invocation)=>Promise<unknown>,
  instructions:()=>string,
  notify:()=>void
}
