import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Codex } from '../server/codex.ts'
import type { Driver } from '../server/driver.ts'
import { start } from '../server/http.ts'
import type { AgentRequest, AgentState } from '../shared/agent.ts'

// Only these fixed diagnostics may reach the console. Keep model output,
// workspace paths and account errors out of the report.
class CheckFailure extends Error {}

async function within<T>(work:Promise<T>,ms:number,step:string) {
  let timer:NodeJS.Timeout|undefined
  const timeout = new Promise<never>((_,reject)=>{
    timer = setTimeout(()=>reject(new CheckFailure(step+' timed out.')),ms)
  })
  try { return await Promise.race([work,timeout]) }
  finally { clearTimeout(timer) }
}

export async function smoke(driver:Driver,streamTimeout=120_000) {
  const marker = 'SPACE-'+randomUUID()
  const path = 'Signal.md'
  const text = [
    'Run one read-only connectivity check. Discover the private space actions.',
    'Use the space tool with action read and argsJson {"path":"Signal.md"}.',
    'Stream the entire marker from the note verbatim, then one sentence confirming the read.',
    'After that message use action ask to ask "Continue?" and wait for input. Do not edit any files.'
  ].join(' ')
  const ready = Promise.withResolvers<void>()
  const exited = Promise.withResolvers<void>()
  let connections = 0, read = false, streamed = '', interrupted = false
  const root = mkdtempSync(join(tmpdir(),'space-smoke-'))
  let service:Awaited<ReturnType<typeof start>>|undefined
  try {
    writeFileSync(join(root,path),marker)
    service = await start(root,0,{
      async connect(folder) {
        await driver.connect(folder)
        connections++
      },
      async run(turn) {
        let streaming = false
        try {
          await driver.run({...turn,
            async call(request) {
              const result = await turn.call(request)
              if (request.action==='read' && request.args.path===path && (result as {text:string}).text===marker)
                read = true
              return result
            },
            observed(event) {
              if (event==='interrupted' && turn.signal.aborted) interrupted = true
              streaming = event==='stream'
            },
            delta(chunk) {
              turn.delta(chunk)
              // A fallback item/completed can deliver text without streaming.
              if (streaming && read) streamed += chunk
              streaming = false
              if (streamed.includes(marker)) ready.resolve()
            }
          })
        } finally { exited.resolve() }
      }
    })
    const agent = (args:AgentRequest) => service!.execute('smoke','agent',args) as Promise<AgentState>
    async function connect(step:string) {
      const state = await within(agent({action:'connect'}),60_000,step)
      if (!state.connected) throw new CheckFailure(step+' failed. Check the CLI, bubblewrap, network and ChatGPT sign-in.')
      return state
    }
    await connect('Connection')
    const id = randomUUID()
    await agent({action:'send',id,text,context:{timezone:'UTC'}})
    await within(Promise.race([ready.promise,exited.promise]),streamTimeout,'Waiting for the streamed marker')
    if (!read) throw new CheckFailure('The private read tool did not return the expected note.')
    if (!streamed.includes(marker)) throw new CheckFailure('No genuine stream delivered the marker.')
    const [active] = (await agent({action:'status'})).jobs
    if (active?.id!==id || !['running','waiting'].includes(active.status) || !active.partial.includes(marker))
      throw new CheckFailure('The marker was unavailable in a running assignment. Interruption remains unverified.')
    const [stopped] = (await agent({action:'stop',id,attempt:active.attempt})).jobs
    await within(exited.promise,10_000,'Interrupting the CLI')
    if (!interrupted || stopped.status!=='stopped') throw new CheckFailure('Missing CLI interruption acknowledgment.')
    const [restored] = (await connect('Reconnection')).jobs
    if (connections!==2 || restored.id!==id || restored.status!=='stopped' || restored.partial!==stopped.partial)
      throw new CheckFailure('Reconnection did not preserve the stopped assignment.')
    if (service.workspace.history.rows().length || service.workspace.store.read(path)?.toString()!==marker)
      throw new CheckFailure('Unexpected workspace changes during the read-only check.')
  } finally {
    try { await service?.close() }
    finally { rmSync(root,{recursive:true,force:true}) }
  }
}

if (import.meta.main) {
  if (process.env.SPACE_LIVE_CODEX!=='1') {
    console.error('Live check disabled. Set SPACE_LIVE_CODEX=1 only with permission for an authenticated model call.')
    process.exitCode = 1
  } else {
    try {
      await smoke(new Codex())
      console.log('Live Codex passed the private read, streaming, interruption and reconnection checks.')
    } catch (error) {
      console.error(error instanceof CheckFailure ? error.message : 'Live check failed. Check local setup and temporary storage.')
      process.exitCode = 1
    }
  }
}
