import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { Codex } from '../server/codex.ts'
import type { AgentCall, Driver, Turn } from '../server/driver.ts'

export type Step = {delta:string} | {wait:number} | {failure:string} |
  {notify:string,params:Record<string,unknown>} |
  ((AgentCall | {script:string}) & {expect?:string,reply?:boolean})
export const executable = fileURLToPath(new URL('./fixture-codex.mjs',import.meta.url))

// Replace only the CLI. Keep the real process boundaries, private MCP, scripts
// and App Server driver, with no access to the machine's login or network.
export function fixture(steps:Step[] | ((turn:Turn)=>Step[]) = [],mode='chatgpt'):Driver {
  async function session(root:string, turn?:Turn) {
    const home = mkdtempSync('/tmp/space-fixture-')
    try {
      const core = readFileSync(new URL('../guidance/instructions.md',import.meta.url),'utf8')
      writeFileSync(join(home,'auth.json'),JSON.stringify({mode,core}))
      const driver = new Codex({offline:{home,executable}})
      if (!turn) return await driver.connect(root)
      await driver.run({...turn,prompt:JSON.stringify({
        prompt:turn.prompt,steps:typeof steps === 'function' ? steps(turn) : steps
      })})
    } finally { rmSync(home,{recursive:true,force:true}) }
  }
  return {connect:root => session(root),run:async turn => { await session(turn.root,turn) }}
}
