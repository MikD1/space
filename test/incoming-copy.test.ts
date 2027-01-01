import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import type { Row } from '../shared/model.ts'
import { Store, rev } from '../server/store.ts'
import { Workspace } from '../server/workspace.ts'

const actor = {window:'test',assignment:'event',attempt:'first'}
const bytes = Buffer.from([255,0,13,10,26,4])
const path = 'Incoming/original.raw'
const to = 'Saved/New/selected.bin'

function fixture(t:test.TestContext, fault?:(point:string,root:string) => void) {
  const root = mkdtempSync(join(tmpdir(),'space-copy-'))
  t.after(() => rmSync(root,{recursive:true,force:true}))
  const file = (name:string) => join(root,name)
  const app = new Workspace(new Store(root,point => fault?.(point,root)))
  writeFileSync(file(path),bytes)
  const args = {path:to,from:{path,rev:app.store.revision(path)}}
  return {root,app,file,args}
}

function create(app:Workspace,args:object,op='event:copy',caller=actor) {
  return app.execute('create',args,op,caller) as {change:Row,rev:string}
}

function reverse(app:Workspace,action:string,args:object) {
  let result = app.execute(action,args,randomUUID(),{window:'test'}) as {token?:string}
  while (result.token) result = app.execute('confirm',{token:result.token},undefined,{window:'test'}) as {token?:string}
}

test('copy preserves exact bytes, commits only the result and replays its receipt after Undo or another attempt',t => {
  const {root,app,file,args} = fixture(t)
  writeFileSync(file('.gitattributes'),'*.bin text eol=lf\n')
  const {change,rev:saved} = create(app,args)
  assert.equal(saved,rev(bytes))
  assert.equal(change.savedRev,saved)
  assert.equal(change.incoming,true)
  assert.deepEqual(change.paths,[to])
  assert.deepEqual(readFileSync(file(path)),bytes)
  assert.deepEqual(readFileSync(file(to)),bytes)
  assert.deepEqual(app.store.git(['show','HEAD:'+to]),bytes)
  assert.equal(app.store.git(['ls-files']).toString(),to+'\n')
  const log = app.store.git(['log','--format=%B']).toString()
  assert.ok(!log.includes(path) && !log.includes(args.from.rev))
  assert.throws(() => create(app,{...args,path:'other'}),/Operation ID reused/)
  rmSync(file('Incoming'),{recursive:true})
  const next = new Workspace(root)
  assert.equal(create(next,args).change.id,change.id)
  reverse(next,'undo',{id:change.id})
  assert.equal(existsSync(file('Saved')),false)
  const retry = create(next,args,'event:again',{...actor,attempt:'retry'})
  assert.equal(retry.change.id,change.id)
  assert.equal(retry.change.state,'Undone')
  assert.equal(retry.rev,saved)
  assert.equal(existsSync(file(to)),false)
  reverse(next,'redo',{id:change.id})
  assert.deepEqual(readFileSync(file(to)),bytes)
  assert.equal(next.history.rows().length,1)
  writeFileSync(file(to),'later edit')
  reverse(next,'undo',{id:change.id})
  assert.equal(next.history.findOp(change.op)?.state,'Kept')
  assert.equal(readFileSync(file(to),'utf8'),'later edit')
})

test('stale identities, unsafe sources, occupied or ignored targets and protected destinations are rejected',t => {
  const {app,file,args} = fixture(t)
  const copy = (params:Partial<typeof args>) => create(app,{...args,...params})
  writeFileSync(file('Existing.bin'),'existing')
  writeFileSync(file('.gitignore'),'Ignored/\n')
  symlinkSync('Incoming',file('Alias'))
  symlinkSync('original.raw',file('Incoming/link'))
  for (const to of ['Existing.bin','existing.bin','Incoming/also','Alias/also','.git/config','.space/settings.json',
    '.space/views/secret/index.html','Ignored/test','Saved/../another']) assert.throws(() => copy({path:to}))
  assert.throws(() => copy({from:{...args.from,path:'Incoming/link'}}))
  assert.throws(() => copy({from:{...args.from,path:'Existing.bin'}}))
  assert.throws(() => create(app,args,''),/operation ID|stable op/)
  linkSync(file(path),file('Incoming/hardlink'))
  assert.throws(() => copy({}))
  rmSync(file('Incoming/hardlink'))
  writeFileSync(file('Incoming/replacement'),bytes)
  renameSync(file('Incoming/replacement'),file(path))
  assert.throws(() => copy({}),/Input changed/)
  assert.equal(readFileSync(file('Existing.bin'),'utf8'),'existing')
  assert.equal(existsSync(file('Saved')),false)
  assert.deepEqual(app.history.rows(),[])
})

test('a change at publication cancels the copy and rolls back its new directories',t => {
  const {app,file,args} = fixture(t,(point,root) => {
    if (point === 'before-ref') writeFileSync(join(root,path),'replacement')
  })
  assert.throws(() => create(app,args),/Input changed/)
  assert.equal(readFileSync(file(path),'utf8'),'replacement')
  assert.equal(existsSync(file('Saved')),false)
  assert.equal(existsSync(file('.space/pending/write.json')),false)
  assert.equal(app.history.rows().length,0)
})

test('a concurrent creator wins even if it writes the same bytes as the planned copy',t => {
  const target = 'Out/file'
  const {app,file,args} = fixture(t,(point,root) => {
    if (point === 'after-first') writeFileSync(join(root,target),bytes,{flag:'wx'})
  })
  assert.throws(() => create(app,{...args,path:target}),/External edit/)
  assert.deepEqual(readFileSync(file(target)),bytes)
  assert.equal(app.history.rows().length,0)
  assert.equal(app.store.warning,'')
  assert.equal(existsSync(file('.space/pending/write.json')),false)
})

test('restart preserves an identical replacement of an unpublished copy',t => {
  const {root,app,file,args} = fixture(t,point => { if (point === 'before-ref') throw Error('crash') })
  assert.throws(() => create(app,args),/crash/)
  writeFileSync(file('replacement'),bytes)
  renameSync(file('replacement'),file(to))
  const replacement = statSync(file(to)).ino
  const reopened = new Store(root)
  assert.match(reopened.warning,/Recovery conflict/)
  assert.equal(statSync(file(to)).ino,replacement)
  assert.equal(existsSync(file('.space/pending/write.json')),true)
  assert.equal(reopened.git(['ls-files']).length,0)
})

test('a copy cannot displace staged entries in parent or child paths',t => {
  const {app,file,args} = fixture(t)
  writeFileSync(file('Saved'),'staged parent')
  app.store.git(['add','Saved'])
  rmSync(file('Saved'))
  mkdirSync(file('Saved'))
  assert.throws(() => create(app,args),/Staged changes/)
  assert.equal(app.store.git(['show',':Saved']).toString(),'staged parent')
  app.store.git(['reset','-q','--','Saved'])
  mkdirSync(file(to),{recursive:true})
  const child = to+'/child'
  writeFileSync(file(child),'staged child')
  app.store.git(['add',child])
  rmSync(file(to),{recursive:true})
  assert.throws(() => create(app,args),/Staged changes/)
  assert.equal(app.store.git(['show',':'+child]).toString(),'staged child')
  assert.equal(existsSync(file(to)),false)
})

test('verification requires both HEAD and the live file to retain the saved bytes',t => {
  const {app,file,args} = fixture(t)
  const saved = create(app,args)
  const ref = saved.change.commit+':'+to
  const object = app.store.git(['rev-parse',ref]).toString().trim()
  assert.ok(app.store.verifiedOutput(to,saved.change.commit))
  assert.equal(app.store.matchesVersion(to,'100644 '+object),saved.rev)
  writeFileSync(file(to),'later version')
  assert.equal(app.store.verifiedOutput(to,saved.change.commit),undefined)
  app.poll()
  writeFileSync(file(to),bytes)
  assert.equal(app.store.revision(to),saved.rev)
  assert.equal(app.store.verifiedOutput(to,saved.change.commit),undefined)
  assert.equal(app.store.matchesVersion(to,'100644 '+object),undefined)
})

for (const point of ['before-ref','after-ref']) test('recover interrupted copy at '+point+' and retry exactly once',t => {
  const {root,app,file,args} = fixture(t,phase => { if (phase === point) throw Error('crash') })
  assert.throws(() => create(app,args),/crash/)
  const pending = readFileSync(file('.space/pending/write.json'),'utf8')
  assert.ok(!pending.includes(path) && !pending.includes(args.from.rev))
  const next = new Workspace(root)
  assert.equal(next.store.warning,'')
  assert.equal(existsSync(file(to)),point === 'after-ref')
  create(next,args)
  assert.deepEqual(readFileSync(file(to)),bytes)
  assert.deepEqual(readFileSync(file(path)),bytes)
  assert.equal(next.history.rows().length,1)
  assert.equal(next.store.git(['status','--porcelain']).length,0)
})

test('group Undo and Redo stream a copy above 256 MiB after removing the source and restarting',t => {
  const {root,app,file,args} = fixture(t)
  const size = 256*1024*1024+1
  truncateSync(file(path),size)
  const saved = create(app,{...args,from:{path,rev:app.store.revision(path)}},'event:big')
  assert.equal(statSync(file(to)).size,size)
  assert.equal(app.store.revision(to),saved.rev)
  const first = app.execute('read',{path:to,rev:saved.rev,as:'bytes'},undefined,actor) as {next:number}
  assert.equal(first.next,4096)
  assert.throws(() => app.execute('read',{path:to},undefined,actor),/as=bytes/)
  assert.equal(app.history.detail(saved.change.id)[0].after,'[File, '+size+' bytes]')
  writeFileSync(file('Incoming/next'),bytes)
  create(app,{path:'Saved/second.bin',from:{path:'Incoming/next',rev:app.store.revision('Incoming/next')}},'event:small')
  rmSync(file('Incoming'),{recursive:true})
  const group = {assignment:actor.assignment}
  reverse(app,'undoGroup',group)
  assert.equal(existsSync(file('Saved')),false)
  const restarted = new Workspace(root)
  reverse(restarted,'redoGroup',group)
  assert.equal(statSync(file(to)).size,size)
  assert.equal(restarted.store.revision(to),saved.rev)
  assert.deepEqual(readFileSync(file('Saved/second.bin')),bytes)
  assert.equal(restarted.history.findOp(saved.change.op)?.state,'Applied')
})
