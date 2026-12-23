import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { bash, type Options } from './codex-sandbox.ts'

const delay = z.int().min(0).max(30_000).optional().describe('Wait up to this many milliseconds for exit. Default 1000.')
export const execArgs = z.strictObject({
  cmd:z.string().min(1).max(32768),yield_time_ms:delay
})
export const writeArgs = z.strictObject({
  session_id:z.uuid(),chars:z.string().max(65536).optional().describe('Send text, including any newline. Omit to poll.'),
  eof:z.boolean().optional().describe('Close stdin after sending the text.'),yield_time_ms:delay
})
type Output = {code:number|null,stdout:string,stderr:string,session_id?:string}

function reject(message:string):never {
  throw Object.assign(Error(message),{name:'SpaceFeedback'})
}

export function terminals(root:string, dir:string, signal:AbortSignal, options:Options) {
  const sessions = new Map<string,{task:ReturnType<typeof bash>,busy:boolean}>()
  let closed = false
  function check() {
    if (closed || signal.aborted) reject('This terminal attempt has ended.')
  }

  async function exchange(id:string, wait=1000, chars='', eof=false):Promise<Output> {
    check()
    const session = sessions.get(id)
    if (!session) reject('Unknown or finished terminal session.')
    if (session.busy) reject('Wait for the current terminal call to finish.')
    const {task} = session
    if (chars || eof) {
      if (!task.stdin.writable) reject('Input closed. Poll for remaining output.')
      if (task.stdin.writableLength > 256*1024) reject('Input buffer full. Poll before writing again.')
      if (eof) task.stdin.end(chars)
      else task.stdin.write(chars)
    }

    session.busy = true
    let timer:NodeJS.Timeout|undefined
    try {
      await Promise.race([task.done,new Promise(resolve => { timer = setTimeout(resolve,wait) })])
      check()
      const result = task.read()
      if (result.code === null) return {...result,session_id:id}
      sessions.delete(id)
      return result
    } catch (error) {
      task.stop()
      await task.done
      sessions.delete(id)
      throw error
    } finally {
      clearTimeout(timer)
      session.busy = false
    }
  }
  return {
    async exec(args:unknown) {
      check()
      const {cmd,yield_time_ms} = execArgs.parse(args)
      // Include exited processes with unread output in the memory bound.
      if (sessions.size >= 4) reject('Four terminal sessions are pending. Poll one to completion before starting another.')
      const id = randomUUID()
      sessions.set(id,{task:bash(root,dir,signal,options,cmd),busy:false})
      return exchange(id,yield_time_ms)
    },
    async write(args:unknown) {
      const {session_id,chars,eof,yield_time_ms} = writeArgs.parse(args)
      return exchange(session_id,yield_time_ms,chars,eof)
    },
    async close() {
      closed = true
      const tasks = [...sessions.values()].map(session => session.task)
      for (const task of tasks) task.stop()
      await Promise.all(tasks.map(task => task.done))
      sessions.clear()
    }
  }
}
