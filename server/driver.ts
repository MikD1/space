export type AgentCall = {action:string,args:Record<string,unknown>,op?:string,requested?:boolean}
export type Turn = {
  root:string, prompt:string, signal:AbortSignal,
  delta:(text:string)=>void, progress:(status:string)=>void,
  call:(request:AgentCall)=>Promise<unknown>
}
export interface Driver {
  connect(root:string):Promise<void>
  run(turn:Turn):Promise<void>
}

