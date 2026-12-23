import type { ChatMessage } from '../shared/agent.ts'

export type AgentCall = {action:string,args:Record<string,unknown>,op?:string,requested?:boolean}
export type AgentItem = {id:string,phase?:ChatMessage['phase']}
export type Turn = {
  root:string, prompt:string, signal:AbortSignal,
  delta:(text:string,item?:AgentItem)=>void,
  completed?:(text:string,item:AgentItem)=>void,
  progress:(status:string,phase?:AgentItem['phase'])=>void,
  observed?:(event:'stream'|'interrupted'|'webSearch')=>void,
  call:(request:AgentCall)=>Promise<unknown>
}
export interface Driver {
  connect(root:string):Promise<void>
  run(turn:Turn):Promise<void>
}
