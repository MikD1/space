import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import type { DraftWrite, Snapshot } from '../shared/api.ts'
import type { Row } from '../shared/model.ts'
import { Store, rev } from '../server/store.ts'
import { Workspace } from '../server/workspace.ts'
import { local } from './control.ts'

const path = 'Travel.md'
const draftID = (window:string, sequence:number) => 'draft:'+window+':'+sequence
const initial = '# Travel\r\n'
const revision = (text:string) => rev(Buffer.from(text))

function fixture(t:TestContext) {
  const parent = mkdtempSync(join(tmpdir(),'space-versions-'))
  t.after(() => rmSync(parent,{force:true,recursive:true}))
  const root = mkdtempSync(join(parent,'notes-'))
  writeFileSync(join(root,path),initial)
  writeFileSync(join(root,'Link.md'),'[[Travel]]')
  writeFileSync(join(root,'NotANote.txt'),'plain text')
  let now = Date.parse('2026-12-10T10:00:00Z')
  const store = new Store(root,undefined,()=>now)
  const app = new Workspace(store)
  const owner = {window:store.openWriter()}
  const op = (sequence:number) => draftID(owner.window,sequence)
  const step = (ms:number) => { now += ms; app.poll() }
  const write = (text:string,op:string,actor=owner) =>
    app.execute('writeDraft',{path,base:store.revision(path),text},op,actor) as DraftWrite
  const finish = (op:string) => app.execute('finishDraft',{path,op},undefined,owner)
  const snapshot = () => app.execute('snapshot',{},undefined,owner) as Snapshot
  const clone = () => {
    const dir = join(parent,'copy')
    execFileSync('git',['clone','-q','--no-local',root,dir])
    return new Workspace(dir)
  }
  return {store,app,write,finish,step,snapshot,clone,owner,op}
}

test('writing for seven minutes publishes at five and finish, including when disk is already current', t => {
  const {store,app,write,finish,step,snapshot,clone,owner,op} = fixture(t)
  const git = (...args:string[]) => store.git(args).toString().trim()
  const head = git('rev-parse','HEAD')
  const first = write(initial+'draft',op(1))
  assert.equal(first.rev,revision(initial+'draft'))
  step(60000)
  write(initial+'paragraph',op(2))
  step(120000)
  const latest = initial+'revised paragraph'
  const edit = write(latest,op(3))
  assert.deepEqual(snapshot().drafts,[{path,op:op(3),rev:edit.rev}])
  step(119999)
  assert.equal(git('rev-parse','HEAD'),head)
  assert.equal(String(store.read(path)),latest)
  assert.deepEqual(snapshot().history,[])
  step(1)
  assert.equal(snapshot().history.length,1)
  const row = snapshot().history[0]
  assert.equal(row.origin,'You')
  assert.equal(app.history.detail(row.id)[0].before,initial)
  assert.equal(app.history.detail(row.id)[0].after,latest)
  step(120000)
  const final = latest+'\r\nOne more sentence'
  write(final,op(4))
  finish(op(3))
  assert.equal(snapshot().history.length,1)
  finish(op(4))
  finish(op(4))
  assert.equal(git('rev-list','--count',head+'..HEAD'),'2')
  assert.deepEqual(snapshot().history.map(r=>r.op),[op(4),op(3)])
  assert.deepEqual(snapshot().drafts,[])
  const copy = clone()
  assert.deepEqual(copy.history.rows(),snapshot().history)
  const id = copy.history.rows()[0].id
  copy.execute('undo',{id},'undo',owner)
  assert.equal(String(copy.store.read(path)),latest)
  copy.execute('redo',{id},'redo',owner)
  assert.equal(String(copy.store.read(path)),final)
})

test('only the editor can defer an existing note and a stale finish cannot publish another edit',t=>{
  const {store,app,write,finish,snapshot,owner,op} = fixture(t)
  const args = {path,base:revision(initial),text:'written'}
  const attempt = (overrides:object) => app.execute('writeDraft',{...args,...overrides},op(1),owner)
  for(const name of ['missing.md','File.view.md','.space/pending/example.md','.space/views/test/view.md','NotANote.txt']){
    assert.throws(()=>attempt({path:name,base:store.revision(name)}))
  }
  const actor = {...owner,assignment:'assistant'}
  assert.throws(()=>app.execute('writeDraft',args,op(1),actor))
  assert.throws(()=>app.execute('finishDraft',{path,op:op(1)},undefined,actor))
  const receipt = write(args.text,op(1))
  assert.deepEqual(app.execute('writeDraft',args,op(1),{window:'reconnected'}),receipt)
  assert.throws(()=>app.execute('writeDraft',{...args,text:'wrong'},op(1),owner),/reused/)
  assert.throws(()=>app.execute('editText',args,op(1),owner),/reused/)
  assert.equal((app.execute('snapshot',{},undefined,actor) as Snapshot).drafts,undefined)
  const window = store.openWriter()
  const next = draftID(window,1)
  write('next writer',next,{window})
  finish(op(1))
  assert.deepEqual(snapshot().history.map(r=>r.op),[op(1)])
  assert.equal(snapshot().drafts?.[0].op,next)
  const replay = app.execute('writeDraft',args,op(1),owner) as DraftWrite
  assert.equal(replay.change?.id,snapshot().history[0].id)
  assert.equal(replay.rev,receipt.rev)
  assert.equal(String(store.read(path)),'next writer')
  finish(next)
  assert.deepEqual(snapshot().history.map(r=>r.op),[next,op(1)])
})

test('a late write cannot resurrect text after a revert, expiry, disconnect or restart',t=>{
  const {app,store,write,finish,step,owner,op} = fixture(t)
  const args = {path,base:revision(initial),text:'Old text'}
  write(args.text,op(1))
  write(initial,op(2))
  finish(op(2))
  step(600_001)
  function rejectLate(workspace:Workspace) {
    for (const actor of [owner,{window:workspace.store.openWriter()}]) {
      for (const text of [args.text,'Substitute']) {
        assert.throws(()=>workspace.execute('writeDraft',{...args,text},op(1),actor),/superseded/)
      }
    }
    assert.equal(String(workspace.store.read(path)),initial)
    assert.deepEqual(workspace.history.rows(),[])
  }
  rejectLate(app)
  store.closeWriter(owner.window)
  rejectLate(app)
  rejectLate(new Workspace(store.root))
})

test('a heading rename and repaired links follow the pending paragraph as a separate reversible action',t=>{
  const {app,store,write,snapshot,owner,op} = fixture(t)
  write(initial+'[[Travel]]',op(1))
  const args = {path,base:store.revision(path),text:'# Journey\r\n[[Travel]]'}
  const renamed = app.execute('writeDraft',args,op(2),owner) as DraftWrite
  assert.equal(renamed.rev,store.revision('Journey.md'))
  assert.equal(String(store.read('Journey.md')),'# Journey\r\n[[Journey]]')
  assert.equal(String(store.read('Link.md')),'[[Journey]]')
  assert.deepEqual(app.execute('writeDraft',args,op(2),owner),renamed)
  assert.deepEqual(snapshot().history.map(r=>r.op),[op(2),op(1)])
  app.execute('undo',{id:renamed.change!.id},'undo',owner)
  assert.equal(String(store.read(path)),initial+'[[Travel]]')
  assert.equal(String(store.read('Link.md')),'[[Travel]]')
})

test('search and a second window see uncommitted text, Codex edits and restores have their own receipts',async t=>{
  const {app,call,send} = await local(t,{[path]:initial})
  const text = initial+'Vacation'
  const args = {path,base:revision(initial),text}
  const window = app.workspace.store.openWriter()
  const mine = draftID(window,1)
  await app.execute(window,'writeDraft',args,mine)
  assert.equal((await app.execute('second','read',{path}) as {text:string}).text,text)
  for(let n=0;n<150;n++){
    if((await app.index.execute('search',{query:'Vacation'})).items.length) break
    await pause(20)
  }
  assert.equal((await app.index.execute('search',{query:'Vacation'})).items[0]?.path,path)
  await send('trip')
  await assert.rejects(call('writeDraft',args,'forbidden'))
  await assert.rejects(call('finishDraft',{path,op:mine}))
  assert.equal(app.workspace.history.rows().length,0)
  const res = await call('replace',{path,rev:revision(text),from:{text:text+' planning'}},'update') as {change:Row}
  assert.deepEqual(app.workspace.history.rows().map(r=>r.origin),['Codex','You'])
  const restore = {id:res.change.id,source:path,side:'before',path,base:revision(text+' planning')}
  const restored = await call('restore',restore,'recover') as {change:Row}
  assert.equal(restored.change.assignment,'trip')
  assert.equal(restored.change.action,'restore')
  assert.deepEqual(await call('restore',restore,'recover'),restored)
  assert.equal(String(app.workspace.store.read(path)),text)
  assert.equal(app.workspace.history.rows().length,3)
})

test('clean shutdown drains the latest text after a lost reply and another startup leaves one version',async t=>{
  const {root,app} = await local(t,{[path]:initial})
  const args = {path,base:revision(initial),text:'already on disk'}
  const window = app.workspace.store.openWriter()
  const disk = draftID(window,1)
  await app.execute(window,'writeDraft',args,disk)
  await app.close()
  assert.equal(app.workspace.history.rows().length,1)
  const restarted = new Workspace(root)
  const result = restarted.execute('writeDraft',args,disk,{window}) as DraftWrite
  assert.equal(result.change?.op,disk)
  assert.equal(restarted.history.rows().length,1)
  assert.equal(String(restarted.store.read(path)),args.text)
})
