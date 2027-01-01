import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import {
  chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, truncateSync, writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import type { Row } from '../shared/model.ts'
import { Store, rev } from '../server/store.ts'
import { Workspace } from '../server/workspace.ts'

const path = 'Report.odd'
const source = 'Source.odd'
const original = Buffer.from([255,0,13,10,26,4])
const output = Buffer.from([0,5,13,10,255])
const actor = {window:'test',assignment:'event',attempt:'first'}

function fixture(t:test.TestContext, fault?:(point:string,root:string) => void, size?:number) {
  const root = mkdtempSync(join(tmpdir(),'space-replace-'))
  t.after(() => rmSync(root,{recursive:true,force:true}))
  const file = (name:string) => join(root,name)
  writeFileSync(file(path),original)
  chmodSync(file(path),0o750)
  writeFileSync(file(source),output)
  if (size) {
    truncateSync(file(path),size)
    truncateSync(file(source),size+1)
  }
  const app = new Workspace(new Store(root,point => fault?.(point,root)))
  const args = {path,rev:app.store.revision(path),from:{path:source,rev:app.store.revision(source)}}
  const replace = (workspace=app) => workspace.execute('replace',args,'replace',actor) as {change:Row,rev:string}
  return {root,app,file,args,replace}
}

function reverse(app:Workspace,id:string,action:'undo'|'redo') {
  return app.execute(action,{id},randomUUID(),actor) as {change:Row}
}

test('replacing an executable preserves its permissions, exact Git bytes and identity across moves',t => {
  const {app,file,args,replace} = fixture(t)
  writeFileSync(file('.gitattributes'),'*.odd text eol=lf\n')
  const saved = replace()
  assert.equal(saved.rev,args.from.rev)
  assert.equal(saved.change.savedRev,saved.rev)
  assert.equal(saved.change.incoming,undefined)
  assert.deepEqual(readFileSync(file(source)),output)
  assert.deepEqual(app.store.git(['show','HEAD:'+path]),output)
  assert.deepEqual(app.store.git(['show','HEAD^:'+path]),original)
  assert.equal(statSync(file(path)).mode & 0o777,0o750)
  assert.match(app.store.git(['ls-tree','HEAD','--',path]).toString(),/^100755 /)
  const to = 'Elsewhere/Report.odd'
  app.execute('move',{path,rev:saved.rev,to},randomUUID(),actor)
  reverse(app,saved.change.id,'undo')
  assert.deepEqual(readFileSync(file(to)),original)
  reverse(app,saved.change.id,'redo')
  assert.deepEqual(readFileSync(file(to)),output)
  writeFileSync(file(path),'unrelated')
  assert.equal(reverse(app,saved.change.id,'undo').change.kept,true)
  assert.deepEqual(readFileSync(file(to)),output)
  assert.equal(readFileSync(file(path),'utf8'),'unrelated')
})

test('inline replacements produce exact revisions and keep a later edit to readable text',t => {
  const {app,file,args} = fixture(t)
  const text = 'April: 20\r\n'
  const {change,rev:saved} = app.execute('replace',{...args,from:{text}},randomUUID(),actor) as {change:Row,rev:string}
  assert.equal(saved,rev(Buffer.from(text)))
  assert.equal(change.savedRev,saved)
  assert.equal(readFileSync(file(path),'utf8'),text)
  assert.equal(statSync(file(path)).mode & 0o777,0o750)
  writeFileSync(file(path),text+'May: 30')
  assert.equal(reverse(app,change.id,'undo').change.kept,true)
  assert.equal(readFileSync(file(path),'utf8'),text+'May: 30')
})

test('replacement refuses stale references, ignored destinations and missing recovery data',t => {
  const {app,file,args,replace} = fixture(t)
  const run = (params:object) => app.execute('replace',{...args,...params},randomUUID(),actor)
  assert.throws(() => run({rev:args.from.rev}),/Stale revision/)
  assert.throws(() => run({from:{path:source,rev:args.rev}}),/Input changed/)
  writeFileSync(file('.gitignore'),'Report.odd\n')
  assert.throws(() => replace(),/ignored/)
  rmSync(file('.gitignore'))
  const blob = app.store.git(['rev-parse','HEAD:'+path]).toString().trim()
  rmSync(file('.git/objects/'+blob.slice(0,2)+'/'+blob.slice(2)))
  assert.throws(() => replace())
  assert.throws(() => app.execute('delete',{path,rev:args.rev},randomUUID(),actor))
  assert.deepEqual(readFileSync(file(path)),original)
  assert.equal(existsSync(file('.space/pending/write.json')),false)
})

test('a later Git exclusion blocks a folder move before link repairs or loading moved files',t => {
  const {app,file} = fixture(t)
  mkdirSync(file('Set'))
  writeFileSync(file('Set/File.odd'),output)
  writeFileSync(file('Link.md'),'[Report](Set/File.odd)')
  app.poll()
  const read = app.store.read.bind(app.store)
  app.store.read = (name,limit) => {
    assert.notEqual(name,'Set/File.odd')
    return read(name,limit)
  }
  for (const ignored of ['Set/File.odd','Moved/File.odd']) {
    writeFileSync(file('.gitignore'),ignored+'\n')
    assert.throws(() => app.execute('move',{path:'Set',rev:'dir',to:'Moved'},randomUUID(),actor),/ignored by Git/)
    assert.equal(existsSync(file('Moved')),false)
    assert.deepEqual(readFileSync(file('Set/File.odd')),output)
    assert.equal(readFileSync(file('Link.md'),'utf8'),'[Report](Set/File.odd)')
  }
})

test('source substitution after installation rolls replacement back to the original bytes and mode',t => {
  const {app,file,replace} = fixture(t,(point,root) => {
    if (point !== 'before-ref') return
    writeFileSync(join(root,'substitute'),output)
    renameSync(join(root,'substitute'),join(root,source))
  })
  assert.throws(() => replace(),/Input changed/)
  assert.deepEqual(readFileSync(file(path)),original)
  assert.equal(statSync(file(path)).mode & 0o777,0o750)
  assert.equal(existsSync(file('.space/pending/write.json')),false)
  assert.deepEqual(app.history.rows(),[])
})

test('a concurrent edit while Git streams the selected bytes wins before installation',t => {
  const {app,file,replace} = fixture(t)
  const run = app.store['run'].bind(app.store)
  const selected = app.store.git(['rev-parse','HEAD:'+source]).toString().trim()
  app.store['run'] = (params,...rest) => {
    const result = run(params,...rest)
    if (params[0] === 'cat-file' && params[2] === selected) writeFileSync(file(path),'concurrent edit')
    return result
  }
  assert.throws(() => replace(),/External edit/)
  assert.equal(readFileSync(file(path),'utf8'),'concurrent edit')
  assert.equal(existsSync(file('.space/pending/write.json')),false)
  assert.equal(app.store.warning,'')
  assert.deepEqual(app.history.rows(),[])
})

for (const phase of ['before-ref','after-ref']) test('recover interrupted replacement at '+phase,t => {
  const {root,file,replace} = fixture(t,point => { if (phase === point) throw Error('crash') })
  assert.throws(() => replace(),/crash/)
  const app = new Workspace(root)
  assert.equal(app.store.warning,'')
  assert.equal(existsSync(file('.space/pending/write.json')),false)
  assert.deepEqual(readFileSync(file(path)),phase === 'after-ref' ? output : original)
  assert.equal(statSync(file(path)).mode & 0o777,0o750)
  const saved = replace(app)
  assert.equal(app.history.rows().length,1)
  reverse(app,saved.change.id,'undo')
  assert.deepEqual(readFileSync(file(path)),original)
})

test('an unpublished replacement cannot roll back an identical file installed by another writer',t => {
  const {root,file,replace} = fixture(t,point => { if (point === 'before-ref') throw Error('crash') })
  assert.throws(() => replace(),/crash/)
  writeFileSync(file('another'),output,{mode:0o750})
  renameSync(file('another'),file(path))
  const replacement = statSync(file(path)).ino
  assert.match(new Store(root).warning,/Recovery conflict/)
  assert.equal(statSync(file(path)).ino,replacement)
  assert.deepEqual(readFileSync(file(path)),output)
  assert.equal(existsSync(file('.space/pending/write.json')),true)
})

test('history and reversals stream both sides of a replacement above the Git output buffer',t => {
  const size = 256*1024*1024+1
  const {root,file,replace,args} = fixture(t,undefined,size)
  const {change} = replace()
  rmSync(file(source))
  const app = new Workspace(root)
  const git = app.store.git.bind(app.store)
  app.store.git = params => {
    assert.notDeepEqual(params.slice(0,2),['cat-file','blob'])
    return git(params)
  }
  const [detail] = app.history.detail(change.id)
  assert.equal(detail.before,'[File, '+size+' bytes]')
  assert.equal(detail.after,'[File, '+(size+1)+' bytes]')
  reverse(app,change.id,'undo')
  assert.equal(app.store.revision(path),args.rev)
  reverse(app,change.id,'redo')
  assert.equal(app.store.revision(path),args.from.rev)
  assert.throws(() => app.execute('delete',{path,rev:args.from.rev},randomUUID(),actor),/Cannot undo deletion/)
  assert.throws(() => app.execute('move',{path,rev:args.from.rev,to:'New.odd'},randomUUID(),actor),/Cannot undo move/)
  assert.equal(app.store.revision(path),args.from.rev)
  writeFileSync(file('Reference.md'),'[[Small]]')
  truncateSync(file('Reference.md'),size)
  writeFileSync(file('Small.md'),'small')
  assert.throws(() => app.execute('move',{path:'Small.md',rev:app.store.revision('Small.md'),to:'Moved.md'},
    randomUUID(),actor),/Cannot verify links in Reference.md/)
  assert.equal(readFileSync(file('Small.md'),'utf8'),'small')
})
