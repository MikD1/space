import { execFileSync } from 'node:child_process'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { History, patch } from '../server/history.ts'
import { Store, type StoredEdit } from '../server/store.ts'
import type { Change } from '../shared/model.ts'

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
  function commit(edits:StoredEdit[], fields:Partial<Change> = {}) {
    const id = randomUUID()
    store.commit({id, op:id, hash:id, time:new Date().toISOString(), origin:'Codex', assignment:'a',
      action:'editText', paths:edits.map(e => e.path), ...fields}, edits)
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
  store.commit({id:'c',op:'o',hash:'h',time:'2026-12-21',origin:actor,action:'editText',paths:[path]},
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
  const edit = execute('editText',{path,base:app.store.revision(path),text:'# Draft\nKeep apples\n'})
  const move = execute('move',{path,rev:app.store.revision(path),to:target})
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
  const move = (path:string, to:string) => app.execute('move',{path,to,rev:app.store.revision(path)},randomUUID(),{window:'test'}) as {change:Change}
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
  const {change} = execute('move',{path:'Old.md',to:'New.md',rev:app.store.revision('Old.md')})
  const {token} = execute('delete',{path:'New.md',rev:app.store.revision('New.md')})
  execute('confirm',{token})
  execute('create',{path:'New.md',from:{text:'# New\nReplacement'}})
  assert.throws(() => execute('undo',{id:change.id}),/deleted path/)
  assert.equal(String(app.store.read('New.md')),'# New\nReplacement')
  assert.equal(String(app.store.read('Ref.md')),'[[New]]')
  assert.equal(app.store.read('Old.md'),null)
})

test('merged requests retain completion while the timeline follows the first parent', t => {
  const root = mkdtempSync(join(tmpdir(), 'space-merge-'))
  t.after(() => rmSync(root, {force:true, recursive:true}))
  const git = (...args:string[]) => execFileSync('git', ['-C',root,'-c','user.name=Tester',
    '-c','user.email=t@example.org','-c','commit.gpgSign=false',...args]).toString().trim()
  const main = new Store(root)
  const branch = git('branch','--show-current')
  const history = new History(main)
  assert.deepEqual(history.completions(),[])
  git('switch','-qc','other')
  const other = new Store(root)
  const filename = '.space/assignments/task.json'
  const completion = {
    id:'task', time:'2026-12-23', attempt:'first', hash:'hash', status:'done' as const,
    changes:[], unsolicited:[]
  }
  const record = {id:'start',op:'start',hash:'hash',action:'conversation',origin:'Space',time:'2026-12-23',
    paths:[filename],hidden:true}
  other.commit(record,[{path:filename,base:'absent',data:Buffer.from('{}')}])
  other.commit({...record,id:'finish',op:'finish'},[{path:filename,base:other.revision(filename),data:null}],completion)
  other.commit({...record,id:'edit',op:'edit',origin:'You',hidden:false,action:'editText',paths:['A.md']},
    [{path:'A.md',base:'absent',data:Buffer.from('Draft')}])
  git('switch','-q',branch)
  git('merge','-q','--no-ff','-m','Merge other','other')
  for (const reader of [history, new History(new Store(root))]) {
    assert.deepEqual(reader.completions(),[completion])
    assert.equal(reader.findOp('edit'),undefined)
    assert.deepEqual(reader.rows().map(row => [row.action,row.paths]), [['external',['A.md']]])
  }
  git('switch','-q','--detach','HEAD^')
  assert.deepEqual(history.completions(),[])
  assert.deepEqual(history.rows(),[])
})

test('malformed, duplicated and unrelated trailers leave external edits visible', t => {
  const root = mkdtempSync(join(tmpdir(), 'space-trailer-'))
  t.after(() => rmSync(root, {force:true, recursive:true}))
  const store = new Store(root), history = new History(store)
  const record = {id:'save-id',op:'save-op',hash:'hash',action:'editText',origin:'You',time:'2026-12-23',paths:['A.md']}
  store.commit(record,[{path:'A.md',base:'absent',data:Buffer.from('Draft')}])
  const message = store.git(['log','-1','--format=%B']).toString()
  const trailer = message.split('Space-Change: ')[1].trim()
  for (const [index,body] of ['{','{"version":2}',trailer + '\nSpace-Change: ' + trailer,trailer,trailer].entries()) {
    const path = index === 4 ? 'A.md' : index + '.md'
    writeFileSync(join(root,path),'External')
    execFileSync('git',['-C',root,'add',path])
    execFileSync('git',['-C',root,'-c','user.name=Tester','-c','user.email=t@example.org',
      'commit','-qm','Space: Save note','-m','Space-Change: ' + body])
    assert.equal(history.rows()[0].action,'external')
    assert.deepEqual(history.rows()[0].paths,[path])
  }
  assert.equal(history.findOp('save-op')?.id,record.id)
  assert.equal(history.rows().length,6)
})

test('reusing a Space message or just its operation ID preserves the first undo target', t => {
  const root = mkdtempSync(join(tmpdir(), 'space-identities-'))
  t.after(() => rmSync(root, {force:true, recursive:true}))
  const filename = 'A.md'
  writeFileSync(join(root,filename),'Draft\n')
  const store = new Store(root)
  const record = {id:'change-id',op:'operation-id',hash:'hash',action:'editText',origin:'You',time:'2026-12-23',paths:[filename]}
  const commit = store.commit(record,[{path:filename,base:store.revision(filename),data:Buffer.from('Draft\nAdded\n')}])
  const message = store.git(['log','-1','--format=%B']).toString()
  const history = new History(store)
  assert.equal(history.findOp(record.op)?.commit,commit)
  for (const [i,args] of [['-C','HEAD'],['-m',message.replace('change-id','other-id')],
    ['-m',message.replace('operation-id','other-op')]].entries()) {
    writeFileSync(join(root,filename),'Draft\nAdded\nOther edit ' + i + '\n')
    execFileSync('git',['-C',root,'-c','user.name=Tester','-c','user.email=t@example.org','commit','-qa',...args])
    assert.equal(history.rows()[0].action,'external')
  }
  for (const reader of [history,new History(new Store(root))]) {
    assert.equal(reader.rows().length,4)
    assert.equal(reader.findOp(record.op)?.commit,commit)
    assert.equal(reader.findOp('other-op'),undefined)
    assert.equal(reader.inverse(record.id,false).edits[0].data?.toString(),'Draft\nOther edit 2\n')
  }
})

test('smaller Git log pages preserve boundaries between adjacent same-tree operations', t => {
  const root = mkdtempSync(join(tmpdir(), 'space-pages-'))
  t.after(() => rmSync(root, {force:true, recursive:true}))
  const store = new Store(root)
  for (const folder of ['a','b','c','d']) {
    store.commit({id:folder,op:folder,hash:folder,action:'mkdir',origin:'You',time:'2026-12-23',paths:[folder]},
      [{path:folder,base:'absent',data:'dir'}])
  }
  const git = store.git.bind(store)
  store.git = args => {
    const count = args.find(arg => arg.startsWith('--max-count='))
    if (count && Number(count.split('=')[1]) > 2)
      throw Object.assign(Error('Git output too large'), {code:'ENOBUFS'})
    return git(args)
  }
  const history = new History(store)
  assert.deepEqual(history.rows().map(r => r.id), ['d','c','b','a'])
  assert.deepEqual(history.inverse('b',false).edits, [{path:'b',base:'dir',data:null}])
})
