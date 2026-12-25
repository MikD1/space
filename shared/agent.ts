import { z } from 'zod'
import type { Entry } from './model.ts'
import { modelChoice, type AgentModel, type ModelChoice } from './models.ts'

// These filenames identify the owner's guidance independently of its headings.
export const preferencePath = '.space/instructions.md'
export const skillName = (path:string) => /^\.space\/skills\/([^/]+)\/SKILL\.md$/.exec(path)?.[1]
export const personalGuidance = (path:string) => path === preferencePath || skillName(path) !== undefined

const key = z.string().regex(/^[A-Za-z0-9_-]{1,160}$/)
const path = z.string().min(1).max(4096)
const quote = z.strictObject({path,text:z.string(),rev:z.string().optional(),from:z.int().optional(),to:z.int().optional()})
export const context = z.strictObject({
  path:z.string().optional(), timezone:z.string(), settings:z.unknown().optional(),
  filters:z.unknown().optional(), selection:z.unknown().optional(),
  quote:quote.optional(), mentions:z.array(path).optional(), pin:path.optional()
})
const text = z.string().trim().min(1).max(100000)
const identity = {id:key,attempt:key}
export const agentRequest = z.discriminatedUnion('action',[
  z.strictObject({action:z.literal('status')}),
  z.strictObject({action:z.literal('connect')}),
  z.strictObject({action:z.literal('chat'),conversation:key}),
  z.strictObject({action:z.literal('send'),id:key,conversation:key.optional(),text,context,codex:modelChoice.optional()}),
  z.strictObject({action:z.literal('chatModel'),conversation:key,previous:modelChoice.nullable(),choice:modelChoice.nullable()}),
  z.strictObject({action:z.literal('pin'),conversation:key,path:path.nullable()}),
  z.strictObject({action:z.literal('answer'),...identity,questionId:key,text}),
  z.strictObject({action:z.literal('approve'),...identity,token:key,allow:z.boolean()}),
  z.strictObject({action:z.literal('stop'),...identity}),
  z.strictObject({action:z.literal('retry'),...identity})
])
export type AgentRequest = z.infer<typeof agentRequest>
export type Context = z.infer<typeof context>
export const messagePhase = z.enum(['commentary','partial_answer','final_answer'])
export type ChatMessage = {
  id:string,role:'user'|'assistant',text:string,assignment?:string,quote?:Context['quote']
  phase?:z.infer<typeof messagePhase>,question?:true,startsGroup?:true
}
export type Chat = {
  id:string,title:string,pin?:string,codex?:ModelChoice,codexError?:string,messages:ChatMessage[]
}
export type ChatHeader = Omit<Chat,'messages'> & {preview?:string}
export type Job = {
  id:string,attempt:string,conversation?:string,status:'running'|'waiting'|'stopped'|'failed'|'interrupted'|'done',
  progress:string,partial:string,stream?:ChatMessage[],time:string,changes:string[],unsolicited:string[],
  processed?:{path:string,rev:string}[]
  question?:string,questionId?:string,deletion?:{token:string,targets:Entry[],references:string[]}
}
export type AgentState = {
  connected:boolean,error?:string,models?:AgentModel[],chats:ChatHeader[],jobs:Job[]
}
