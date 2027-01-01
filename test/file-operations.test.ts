import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { FileListResult, FileStat, ReadBytesResult } from '../shared/api.ts'
import { rev } from '../server/store.ts'
import { Workspace, type Actor } from '../server/workspace.ts'
import { readBytes } from '../sdk/files.ts'
import { local } from './control.ts'

const agent = {window:'test',assignment:'batch',attempt:'one'}
const invocation = {...agent,invocation:{instance:'gallery',name:'photo',revision:1}}
const browser = {window:'test'}

function workspace(t:test.TestContext) {
  const root = mkdtempSync(join(tmpdir(),'space-files-'))
  t.after(() => rmSync(root,{recursive:true,force:true}))
  const file = (path:string) => join(root,path)
  const path = 'Sample.odd'
  const data = Buffer.from([255,0,1,2,3])
  writeFileSync(file(path),data)
  const app = new Workspace(root)
  const run = <T>(action:string,args:object,actor:Actor=browser) => app.execute(action,args,randomUUID(),actor) as T
  return {app,file,path,data,run}
}

test('the delete plan checks the exact file revision in its own snapshot', t => {
  for (const folder of [false,true]) {
    const {app,file,path,run,data} = workspace(t)
    const snapshot = app.store.tree.bind(app.store)
    const replacement = folder ? path+'/new' : path
    t.mock.method(app.store,'tree',()=>{
      if (folder) {
        rmSync(file(path))
        mkdirSync(file(path))
      }
      writeFileSync(file(replacement),'new contents')
      return snapshot()
    },{times:1})
    assert.throws(()=>run('delete',{path,rev:rev(data)},folder ? invocation : agent),/target changed/)
    assert.equal(readFileSync(file(replacement),'utf8'),'new contents')
    assert.deepEqual(app.history.rows(),[])
  }
})

test('all readers check versions on continuation and reject a changed folder between pages', t => {
  const {run,path,data,file} = workspace(t)
  writeFileSync(file('Second.odd'),'two')
  const {next} = run<FileListResult>('files',{limit:1})
  assert.ok(next)
  for (const actor of [browser,agent,invocation]) {
    const {ref,size} = run<FileStat>('stat',{path},actor)
    assert.equal(size,data.length)
    assert.deepEqual(ref,{path,rev:rev(data)})
    const first = run<ReadBytesResult>('read',{path,as:'bytes',length:2},actor)
    assert.equal(first.next,2)
    assert.equal(first.base64,data.subarray(0,2).toString('base64'))
    assert.throws(()=>run('read',{path,as:'bytes',offset:first.next},actor))
    const last = run<ReadBytesResult>('read',{...ref,as:'bytes',offset:first.next},actor)
    assert.equal(last.base64,data.subarray(2).toString('base64'))
    assert.equal(last.next,undefined)
  }
  writeFileSync(file(path),'changed')
  assert.throws(()=>run('read',{path,rev:rev(data),as:'bytes',offset:2}),/Input changed/)
  assert.throws(()=>run('files',{cursor:next}),/inventory changed/)
  assert.throws(()=>run('stat',{path:'https://example.com/'}))
})

test('private materials are readable to the agent only within their allowed scope', t => {
  const {file,run,path} = workspace(t)
  for (const source of ['.space/skills/archive/SKILL.md','.space/attachments/scan.bin','Incoming/input']) {
    mkdirSync(file(source.slice(0,source.lastIndexOf('/'))),{recursive:true})
    writeFileSync(file(source),'content')
    const {ref} = run<FileStat>('stat',{path:source},agent)
    for (const action of ['read','stat']) assert.throws(()=>run(action,{path:source},invocation))
    assert.throws(()=>run('create',{path:'Hidden',from:ref},invocation))
    run('create',{path:source.split('/').at(-1),from:ref},agent)
  }
  assert.throws(()=>run('create',{path,from:{text:'collision'}}),/already taken/)
  assert.throws(()=>run('editText',{path:'Other.md',base:'absent',text:'Hi'}))
  assert.throws(()=>run('pasteImage',{path:'inline.jpg',base64:'AQID'}))
})

test('whole-file saves validate complete Markdown, preserve its path and allow large CSV files', t => {
  const {app,file,path,run} = workspace(t)
  const from = run<FileStat>('stat',{path}).ref
  for (const invalid of [from,{text:'x\0y'},{base64:'/w=='}])
    assert.throws(()=>run('create',{path:'Bad.md',from:invalid}),/UTF-8 Markdown/)
  const note = 'Good.md'
  run('create',{path:note,from:{text:'# Good'}})
  const moved = 'Next.md'
  run('move',{...run<FileStat>('stat',{path:note}).ref,to:moved})
  const ref = run<FileStat>('stat',{path:moved}).ref
  const args = {...ref,from:{text:'# Different'}}
  app.hasUnsavedDraft = path=>path === moved
  assert.throws(()=>run('replace',args),/draft/)
  app.hasUnsavedDraft = ()=>false
  run('replace',args)
  assert.equal(readFileSync(file(moved),'utf8'),'# Different')
  const table = 'Large.csv'
  const text = 'Name\r\n'+'X'.repeat(1024*1024)
  run('create',{path:table,from:{text}})
  assert.equal(readFileSync(file(table),'utf8'),text)
  assert.throws(()=>run('csv',{path:table}))
})

test('an oversized inline read fails before allocation while byte ranges remain available',async t => {
  const {file,path,run} = workspace(t)
  const limit = 32*1024*1024
  truncateSync(file(path),limit+1)
  assert.throws(()=>run('read',{path}),/bytes/)
  let calls = 0
  await assert.rejects(readBytes(async (action,args)=>{
    calls++
    return run(action,args)
  },{path},undefined,limit),/too large/)
  assert.equal(calls,1)
  const ref = run<FileStat>('stat',{path}).ref
  assert.equal(run<ReadBytesResult>('read',{...ref,as:'bytes',offset:limit}).base64,'AA==')
})

test('inventory reports inaccessible folders without blocking a separate set of inputs', async t => {
  const {root,send,call} = await local(t,{'Locked/file':'private','Incoming/Scan':'scan'})
  await send('list')
  const locked = join(root,'Locked')
  chmodSync(locked,0)
  try {
    const list = async (folder:string) => (await call('files',{inventory:true,folder}) as
      {items:{path:string,unreadable:boolean}[]}).items
    assert.deepEqual((await list('Incoming')).map(item=>item.path),['Incoming/Scan'])
    assert.ok((await list('')).some(item=>item.path === 'Locked' && item.unreadable))
  } finally { chmodSync(locked,0o700) }
})

test('the agent sees which note blocked link checks without exposing a host path', async t => {
  const {root,send,call} = await local(t,{'Hidden.md':'[[Trip]]','Trip.md':'Plan'})
  await send('move')
  const note = join(root,'Hidden.md')
  chmodSync(note,0)
  try {
    const args = {path:'Trip.md',rev:rev(Buffer.from('Plan')),to:'Plans.md'}
    const result = await call('batch',{items:[{action:'move',args,op:'move'}]}) as {error:string}[]
    assert.equal(result[0].error,'Cannot verify links in Hidden.md')
    assert.equal(readFileSync(join(root,'Trip.md'),'utf8'),'Plan')
  } finally { chmodSync(note,0o600) }
})
