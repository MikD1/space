import { channel } from 'node:diagnostics_channel'
import type { AgentCall } from './driver.ts'

// In-process subscribers only. Keep prompts, arguments and results private.
// File paths and requested schema names identify the sources.
export const contextTrace = channel('space.context')

export function traceAction(attempt:string,{action,args}:AgentCall) {
  if (!contextTrace.hasSubscribers) return
  const source = action === 'actions' ? {names:args.names ?? []}
    : ['read','resource','document','readView'].includes(action) ? {path:args.path}
    : action === 'transcript' ? {conversation:args.conversation}
    : ['example','loadSource'].includes(action) ? {implementation:args.implementation}
    : {}
  contextTrace.publish({attempt,action,...source})
}
