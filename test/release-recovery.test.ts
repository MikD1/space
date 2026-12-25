import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { start } from '../server/http.ts'
import type { AgentState } from '../shared/agent.ts'
import { fixture } from './fixture.ts'
import { releaseTest } from './release.ts'

for (const phase of ['after-first','after-ref']) for (const edit of [false,true]) {
  test('linked move killed '+phase+(edit?' with later external edit':''),async t => {
    const env = await releaseTest(t,{'A.md':'old','Linked.md':'See [[A]]','Staged.md':'baseline'})
    await env.stop()
    const {root,put,read} = env
    const exists = (path:string) => existsSync(join(root,path))
    const git = (...args:string[]) => execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim()
    put('Staged.md','independently staged')
    git('add','--','Staged.md')
    put('Staged.md','even newer')
    const child = spawnSync(process.execPath,['test/crash-move.ts',root,phase],{timeout:10000})
    assert.equal(child.signal,'SIGKILL',child.stderr.toString())
    const pending = '.space/pending/write.json'
    assert.ok(exists(pending))
    const published = phase === 'after-ref'
    const first = exists('B.md') ? 'B.md' : !exists('A.md') ? 'A.md' : 'Linked.md'
    if (edit) put(first,'intervening edit')
    const page = await env.restart()
    const active = published ? 'B.md' : 'A.md'
    const inactive = published ? 'A.md' : 'B.md'
    const link = published ? 'See [[B]]' : 'See [[A]]'
    assert.equal(read(active),edit && first===active ? 'intervening edit':'old')
    assert.equal(exists(inactive),edit && first===inactive)
    if (edit) assert.equal(read(first),'intervening edit')
    assert.equal(read('Linked.md'),edit && first==='Linked.md'?'intervening edit':link)
    assert.equal(git('show',':'+active),'old')
    assert.equal(git('ls-files',inactive),'')
    assert.equal(git('show',':Linked.md'),link)
    assert.equal(git('diff','--cached','--name-only'),'Staged.md')
    assert.equal(git('show',':Staged.md'),'independently staged')
    assert.equal(read('Staged.md'),'even newer')
    assert.equal(exists(pending),edit)
    if (edit) await page.getByText('Recovery conflict at '+first,{exact:false}).first().waitFor()
    else assert.equal(env.service.workspace.store.warning,'')
    const state = await env.service.execute('inspection','agent',{action:'status'}) as AgentState
    const moves = env.service.workspace.history.rows().filter(row=>row.action==='move')
    assert.equal(moves.length,Number(published))
    assert.deepEqual(state.jobs[0].changes,moves.map(row=>row.id))
    const card = page.getByRole('region',{name:'Codex changes'})
    if (published) {
      await card.waitFor()
      assert.match(await card.innerText(),/B/)
    } else assert.equal(await card.count(),0)
  })
}

test('disconnected draft warns on close and compares against an intervening disk edit', async t => {
  const env = await releaseTest(t,{'Plan.md':'Old plan'})
  const {page,service,root,put,read} = env
  const button = (name:string) => page.getByRole('button',{name,exact:true})
  await button('Plan').click()
  await button('Edit Markdown').click()
  const editor = page.getByRole('textbox',{name:'Markdown'})
  await editor.focus()
  await service.close()
  await page.getByText(/Disconnected|Cannot reach/).waitFor()
  await editor.focus()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText('Новое решение')
  await editor.getByText('Новое решение',{exact:true}).waitFor()
  assert.equal(await page.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true}))),false)
  assert.equal(read('Plan.md'),'Old plan')
  put('Plan.md','Outside replacement')
  const restarted = await start(root,Number(new URL(service.url).port),fixture())
  try {
    await button('Compare').click()
    const dialog = page.getByRole('dialog')
    assert.match(await dialog.innerText(),/Новое решение/)
    assert.match(await dialog.innerText(),/Outside replacement/)
    assert.equal(read('Plan.md'),'Outside replacement')
    assert.equal(await editor.innerText(),'Новое решение')
  } finally { await restarted.close() }
})
