import { execFileSync } from 'node:child_process'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { History, patch } from '../server/history.ts'
import { Store } from '../server/store.ts'
import type { Change, Edit } from '../shared/model.ts'

test('invert only identified spans, keep ambiguous writing', () => {
  assert.equal(patch('- [x] A 📅 2026-01-01', '- [ ] A 📅 2026-01-01', '- [x] A 📅 2026-01-02'), '- [ ] A 📅 2026-01-02')
  assert.equal(patch('Books\nSolaris\n', 'Books\n', 'Books\nSolaris\nReview'), 'Books\nReview')
  assert.equal(patch('Books\nSolaris\n', 'Books\n', 'Books\nSolaris\nSolaris\n'), undefined)
  assert.equal(patch('- [x] Paint\n- [ ] Read\n', '- [ ] Paint\n- [ ] Read\n', '- [ ] Paint\n- [x] Read\n'), undefined)
  assert.equal(patch('One: urgent\nTwo: pending\n', 'One: \nTwo: pending\n', 'One: cancel\nTwo: urgent\n'), undefined)
  assert.equal(patch('Chosen', 'Rejected', 'Changed'), undefined)
})

test('interrupted group undo survives restart and skips a separate undo', t => {
  const root = mkdtempSync(join(tmpdir(), 'space-history-'))
  t.after(() => rmSync(root, {force:true, recursive:true}))
  const notes = ['A.md','B.md','C.md','D.md']
  for (const name of notes) writeFileSync(join(root, name), 'Draft\n')
  let store = new Store(root), history = new History(store)
  function commit(edits:Edit[], fields:Partial<Change> = {}) {
    const id = randomUUID()
    store.commit({id, op:id, hash:id, time:new Date().toISOString(), origin:'Codex', assignment:'a',
      action:'save', paths:edits.map(e => e.path), ...fields}, edits)
    assert.equal(history.findOp(id)?.id, id)
    return id
  }
  const ids = notes.map(path => commit([{path, base:store.revision(path), data:Buffer.from('Draft\nSolaris\n')}]))
  function reverse(id:string, redo = false, group?:string) {
    const {edits, kept} = history.inverse(id, redo)
    commit(edits, {inverse:id, action:redo ? 'redo' : 'undo', group, kept})
  }
  reverse(ids[0])
  for (const id of history.members('a',false).slice(0,2)) reverse(id,false,'all')
  store = new Store(root)
  history = new History(store)
  assert.deepEqual(history.members('a',true), ids.slice(2))
  writeFileSync(join(root, notes[3]), 'Draft\nLater\n')
  store.observe()
  for (const id of history.members('a', true)) reverse(id,true,'reapply')
  assert.equal(store.read(notes[3])?.toString(),'Draft\nSolaris\nLater\n')
  assert.equal(store.read(notes[0])?.toString(),'Draft\n')
  assert.equal(history.detail(ids[1])[0].before,'Draft\n')
  writeFileSync(join(root, notes[1]), 'Draft\nSolaris\nSolaris\n')
  store.observe()
  reverse(ids[1])
  assert.equal(history.findOp(ids[1])?.state, 'Kept')
  assert.equal(store.read(notes[1])?.toString(), 'Draft\nSolaris\nSolaris\n')
})

test('existing initial commit is readable and external history survives a full clone', t => {
  const root = mkdtempSync(join(tmpdir(), 'space-clone-'))
  t.after(() => rmSync(root, {force:true, recursive:true}))
  execFileSync('git',['init','-q',root])
  const path = 'Draft.md'
  writeFileSync(join(root, path),'outside')
  execFileSync('git',['-C',root,'add',path])
  execFileSync('git',['-C',root,'-c','user.name=Tester','-c','user.email=t@example.org','commit','-qm','Initial'])
  const store = new Store(root)
  const actor = 'You'
  store.commit({id:'c',op:'o',hash:'h',time:'2026-12-21',origin:actor,action:'save',paths:[path]},
    [{path,base:store.revision(path),data:Buffer.from('change')}])
  const clone = join(root,'copy')
  execFileSync('git',['clone','-q','--no-local',root,clone])
  const reopened = new History(new Store(clone))
  assert.equal(reopened.rows().length,2)
  assert.deepEqual(reopened.detail(reopened.rows()[1].id),[{path,before:null,after:'outside'}])
  assert.deepEqual(reopened.detail('c'),[{path,before:'outside',after:'change'}])
  assert.equal(reopened.inverse('c',false).edits[0].data?.toString(),'outside')
})

test('undo follows a verified move and repairs newly added references', async t => {
  const { Workspace } = await import('../server/workspace.ts')
  const root = mkdtempSync(join(tmpdir(), 'space-rename-'))
  t.after(() => rmSync(root, {force:true, recursive:true}))
  const path = 'Draft.md', target = 'Result.md'
  writeFileSync(join(root,path),'# Draft\n')
  const app = new Workspace(root)
  const execute = (action:string,args:object) => (app.execute(action,args,randomUUID(),{window:'local'}) as {change:Change}).change.id
  const edit = execute('save',{path,base:app.store.revision(path),text:'# Draft\nKeep apples\n'})
  const move = execute('move',{path,base:app.store.revision(path),to:target})
  const link = 'See [[Result]]\n'
  writeFileSync(join(root,'Link.md'),link)
  app.poll()
  execute('undo',{id:edit})
  assert.equal(String(app.store.read(target)),'# Result\n')
  execute('undo',{id:move})
  assert.equal(String(app.store.read('Link.md')),'See [[Draft]]\n')
  assert.equal(String(app.store.read(path)),'# Draft\n')
  execute('redo',{id:edit})
  assert.equal(String(app.store.read(path)),'# Draft\nKeep apples\n')
  execute('redo',{id:move})
  assert.equal(String(app.store.read('Link.md')),link)
  assert.equal(String(app.store.read(target)),'# Result\nKeep apples\n')
  writeFileSync(join(root,path),'Unrelated')
  assert.throws(() => execute('undo',{id:edit}), /reused/)
  assert.equal(String(app.store.read(path)),'Unrelated')
})

test('undo of an earlier move cannot take a replacement at an intermediate path', async t => {
  const { Workspace } = await import('../server/workspace.ts')
  const root = mkdtempSync(join(tmpdir(), 'space-intermediate-'))
  t.after(() => rmSync(root, {force:true, recursive:true}))
  writeFileSync(join(root,'A.md'),'Original')
  const app = new Workspace(root)
  const move = (path:string, to:string) => app.execute('move',{path,to,base:app.store.revision(path)},randomUUID(),{window:'test'}) as {change:Change}
  const {change} = move('A.md','B.md')
  move('B.md','C.md')
  writeFileSync(join(root,'B.md'),'Replacement')
  assert.throws(() => app.execute('undo',{id:change.id},'undo',{window:'test'}),/moved again/)
  assert.equal(String(app.store.read('B.md')),'Replacement')
  assert.equal(String(app.store.read('C.md')),'Original')
})

test('undo cannot relocate a replacement after a confirmed deletion', async t => {
  const { Workspace } = await import('../server/workspace.ts')
  const root = mkdtempSync(join(tmpdir(), 'space-replacement-'))
  t.after(() => rmSync(root, {force:true, recursive:true}))
  writeFileSync(join(root,'Old.md'),'# Old')
  writeFileSync(join(root,'Ref.md'),'[[Old]]')
  const app = new Workspace(root)
  const execute = (action:string,args:object) => app.execute(action,args,randomUUID(),{window:'test'}) as {change:Change,token:string}
  const {change} = execute('move',{path:'Old.md',to:'New.md',base:app.store.revision('Old.md')})
  const {token} = execute('delete',{path:'New.md',base:app.store.revision('New.md')})
  execute('confirm',{token})
  execute('save',{path:'New.md',base:'absent',text:'# New\nReplacement'})
  assert.throws(() => execute('undo',{id:change.id}),/deleted path/)
  assert.equal(String(app.store.read('New.md')),'# New\nReplacement')
  assert.equal(String(app.store.read('Ref.md')),'[[New]]')
  assert.equal(app.store.read('Old.md'),null)
})
