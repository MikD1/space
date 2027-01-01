import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { Row } from '../shared/model.ts'
import { Workspace } from '../server/workspace.ts'

function example(t:TestContext) {
  const root = mkdtempSync(join(tmpdir(),'space-restore-'))
  t.after(() => rmSync(root,{recursive:true,force:true}))
  const path = 'Kyoto.md'
  const original = '# Kyoto\r\nMeet at the station.\r\n'
  writeFileSync(join(root,path),original)
  writeFileSync(join(root,'Link.md'),'[[Kyoto]]')
  const app = new Workspace(root)
  const base = (name = path) => app.store.revision(name)
  const change = (action:string,args:object,op:string = randomUUID()) =>
    (app.execute(action,args,op,{window:'local'}) as {change:Row}).change
  const save = (text:string) => change('editText',{path,base:base(),text})
  const read = (name = path) => app.store.read(name)?.toString()
  return {root,app,path,original,base,read,change,save}
}

test('return to 10:10 and 10:25, replay, undo and recover both restorations in a full clone',t => {
  const {root,app,path,base,read,change,save} = example(t)
  const versions = [5,10,15,20,25].map(minute => save('Kyoto at 10:'+minute))
  const back = {id:versions[1].id,source:path,path,side:'after',base:base()}
  const first = change('restore',back,'first')
  assert.equal(first.action,'restore')
  assert.equal(read(),'Kyoto at 10:10')
  assert.equal(change('restore',back,'first').id,first.id)
  assert.throws(() => change('restore',{...back,side:'before'},'first'),/reused/)
  assert.throws(() => change('restore',{...back,base:base()}),/already matches/)
  change('undo',{id:first.id})
  assert.equal(read(),'Kyoto at 10:25')
  change('redo',{id:first.id})
  assert.equal(read(),'Kyoto at 10:10')
  const last = change('restore',{...back,id:versions[4].id,base:base()})
  assert.equal(read(),'Kyoto at 10:25')
  const copy = join(root,'copy')
  execFileSync('git',['clone','-q','--no-local',root,copy])
  for (const dir of [root,copy]) {
    const reopened = new Workspace(dir)
    const result = reopened.execute('restore',back,'first',{window:'reopened'}) as {change:Row}
    assert.equal(result.change.id,first.id)
    assert.equal(reopened.history.rows().length,7)
    assert.equal(reopened.history.detail(first.id)[0].after,'Kyoto at 10:10')
    assert.equal(reopened.history.detail(last.id)[0].after,'Kyoto at 10:25')
    assert.equal(reopened.store.read(path)?.toString(),'Kyoto at 10:25')
  }
})

test('restore only the selected note across verified moves, with a different note at the old name',t => {
  const {original,path,base,read,change,save} = example(t)
  const edit = save('# Kyoto\nMeet at the gate.')
  const moved = change('move',{path,rev:base(),to:'Japan.md'})
  const current = 'Trip.md'
  change('move',{path:'Japan.md',rev:base('Japan.md'),to:current})
  change('create',{path,from:{text:'New note'}})
  const args = {id:edit.id,source:path,path:current,base:base(current),side:'before'}
  assert.throws(() => change('restore',{...args,path,base:base()}),/moved/)
  const restored = change('restore',args)
  assert.deepEqual(restored.paths,[current])
  assert.equal(read(current),original)
  assert.equal(read('Link.md'),'[[Trip]]')
  assert.equal(read(),'New note')
  change('restore',{...args,id:moved.id,base:base(current)})
  assert.equal(read(current),'# Kyoto\nMeet at the gate.')
  assert.equal(read(),'New note')
})

test('restore rejects stale input, unavailable versions, substituted paths, binary content and reused names',t => {
  const {root,app,path,base,read,change,save} = example(t)
  const edit = save('After')
  const args = {id:edit.id,source:path,path,base:base(),side:'before'}
  const before = app.history.rows().length
  for (const patch of [{id:'HEAD^'}, {source:'Link.md'}, {source:'.space/chats/private.md'},
    {path:'Link.md',base:base('Link.md')}, {path:'Tasks.view.md'}, {ref:'HEAD'}, {side:'HEAD'}])
    assert.throws(() => change('restore',{...args,...patch}))
  assert.equal(app.history.rows().length,before)
  writeFileSync(join(root,path),'Outside')
  assert.throws(() => change('restore',args),/changed/)
  assert.equal(read(),'Outside')
  app.poll()
  const {token} = app.execute('delete',{path,rev:base()},'delete',{window:'local'}) as {token:string}
  const removed = change('confirm',{token})
  assert.throws(() => change('restore',{...args,base:'absent'}),/deleted/)
  change('create',{path,from:{text:'After'}})
  assert.throws(() => change('restore',args),/deleted/)
  assert.throws(() => change('restore',{...args,id:removed.id}),/deleted/)
  assert.equal(read(),'After')
  writeFileSync(join(root,'Raw.md'),Buffer.from([255]))
  app.poll()
  const raw = app.history.rows()[0]
  writeFileSync(join(root,'Raw.md'),'Readable')
  app.poll()
  assert.throws(() => change('restore',{id:raw.id,source:'Raw.md',side:'after',path:'Raw.md',base:base('Raw.md')}),/unavailable/)
  assert.equal(read('Raw.md'),'Readable')
})

test('undoing a restore cannot edit a replacement after undoing creation or redoing deletion',t => {
  const {app,base,read,change} = example(t)
  const remove = (action:string,args:object) => {
    const {token} = app.execute(action,args,randomUUID(),{window:'local'}) as {token:string}
    return change('confirm',{token})
  }
  for (const path of ['Undo.md','Redo.md']) {
    const save = (text:string) => change('editText',{path,text,base:base(path)})
    const created = change('create',{path,from:{text:'New note'}})
    save('Other text')
    const restored = change('restore',{id:created.id,path,source:path,side:'after',base:base(path)})
    if (path === 'Undo.md') {
      remove('undo',{id:created.id})
      change('redo',{id:created.id})
      assert.equal(app.history.detail(restored.id)[0].restoreUnavailable,undefined)
      remove('undo',{id:created.id})
    } else {
      const deleted = remove('delete',{path,rev:base(path)})
      change('undo',{id:deleted.id})
      assert.equal(app.history.detail(restored.id)[0].restoreUnavailable,undefined)
      remove('redo',{id:deleted.id})
    }
    assert.equal(base(path),'absent')
    change('create',{path,from:{text:'New note'}})
    assert.match(app.history.detail(restored.id)[0].restoreUnavailable ?? '',/deleted/)
    assert.throws(() => change('undo',{id:restored.id}),/deleted/)
    assert.equal(read(path),'New note')
  }
})

test('a Codex restore publishes pending writing first and remains separately reversible',t => {
  const {app,path,base,read,original,change,save} = example(t)
  const edit = save('Earlier edit')
  const window = app.store.openWriter()
  app.execute('writeDraft',{path,base:base(),text:'Current draft'},'draft:'+window+':1',{window})
  const args = {id:edit.id,path,source:path,side:'before',base:base()}
  app.execute('restore',args,'restore',{window:'local',assignment:'recover'})
  const [restored,draft] = app.history.rows()
  assert.equal(restored.assignment,'recover')
  assert.equal(restored.origin,'Codex')
  assert.equal(draft.origin,'You')
  assert.equal(app.history.detail(draft.id)[0].after,'Current draft')
  assert.equal(read(),original)
  change('undoGroup',{assignment:'recover'})
  assert.equal(read(),'Current draft')
})
