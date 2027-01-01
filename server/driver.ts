import type { ChatMessage } from '../shared/agent.ts'
import type { AgentModel, ModelChoice } from '../shared/models.ts'

export type AgentCall = {action:string,args:Record<string,unknown>,op?:string,requested?:boolean}
// Only the private command runtime supplies this capability, outside tool arguments.
export type Scratch = {root:string,signal:AbortSignal}
export type AgentItem = {id:string,phase?:ChatMessage['phase']}
export type Turn = {
  root:string, prompt:string, signal:AbortSignal, codex:ModelChoice,
  delta:(text:string,item:AgentItem)=>void,
  completed:(text:string,item:AgentItem)=>void,
  progress:(status:string,phase?:AgentItem['phase'])=>void,
  observed?:(event:'stream'|'interrupted'|'webSearch'|'run_script'|'exec_command'|'write_stdin')=>void,
  call:(request:AgentCall,scratch?:Scratch)=>Promise<unknown>
}
export interface Driver {
  connect(root:string):Promise<AgentModel[]>
  run(turn:Turn):Promise<void>
}
