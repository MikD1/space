import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { Store, rev } from '../server/store.ts'
import { History } from '../server/history.ts'

const note = 'Travel.md'
const interval = 300_000
function fixture(t: test.TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'space-draft-'))
  t.after(() => rmSync(root, {recursive:true, force:true}))
  const filename = (path:string) => join(root,path)
  const write = (path:string, value:string) => writeFileSync(filename(path),value)
  write(note,'Plan\r\n')
  write('Other.md','Original')
  let now = 0, crash = ''
  const open = () => new Store(root,point => {
    if (crash === point) throw Error('Crash at ' + point)
  },() => now)
  const store = open()
  const window = store.openWriter()
  const op = (sequence:number) => 'draft:'+window+':'+sequence
  const draft = (text:string,id:string=op(1)) => {
    const base = store.revision(note)
    return store.writeDraft(note,base,text,window,id,rev(Buffer.from(text)))
  }
  return {
    root,store,write,filename,draft,window,op,
    git:(...args:string[])=>store.git(args).toString().trimEnd(),
    at:(n:number)=>{now=n},
    crashAt:(point:string)=>{crash=point},
    restart:()=>{crash='';return open()},
    journals:()=>readdirSync(filename('.space/pending')),
  }
}

test('no commit between deadlines, including a complete revert and stale requests against the same base',t=>{
  const {store,op,draft,at,git,journals}=fixture(t)
  const first=draft('A',op(1))
  assert.deepEqual(store.replayDraft(op(1),rev(Buffer.from('A'))),first)
  assert.throws(()=>store.replayDraft(op(1),'other'),/reused/)
  const last=draft('Plan\r\n',op(2))
  assert.throws(()=>draft('A',op(1)),/superseded/)
  store.finishDraft(note,op(1))
  assert.deepEqual(store.draftWrites(),[{path:note,op:op(2),rev:last.rev}])
  at(interval)
  store.observe()
  store.finishDraft(note,op(2))
  assert.equal(git('rev-list','--count','HEAD'),'1')
  assert.deepEqual(journals(),[])
  assert.throws(()=>draft('A',op(1)),/superseded/)
  const history=new History(store)
  for(let n=1;n<=5;n++) {
    at(n*interval+(n===1?0:2_000))
    draft('Now '+n,op(2*n+1))
    at((n+1)*interval-100)
    draft('Updated '+n,op(2*n+2))
    store.observe()
    assert.equal(history.rows().length,n-1)
    at((n+1)*interval)
    assert.equal(store.observe(),true)
    assert.equal(history.rows().length,n)
    assert.equal(history.rows()[0].op,op(2*n+2))
    assert.equal(git('show','HEAD:'+note),'Updated '+n)
  }
  store.finishDraft(note,op(12))
  assert.equal(history.rows().length,5)
  assert.deepEqual(journals(),[])
})

test('a pending version is isolated from other commits, preserves staging and precedes a related action',t=>{
  const {store,draft,git,write,journals}=fixture(t)
  write('Staged.md','Staged')
  git('add','Staged.md')
  write('Staged.md','Unstaged')
  write(note,'Edited elsewhere')
  draft('Now typing')
  assert.equal(git('show','HEAD:'+note),'Edited elsewhere')
  assert.equal(git('log','-1','--format=%s'),'Space external')
  store.observe()
  const commit = (path:string) => {
    const id=randomUUID()
    store.commit({id,op:id,hash:id,action:'editText',time:new Date().toISOString(),origin:'Codex',paths:[path]},
      [{path,base:store.revision(path),data:Buffer.from('Answer')}])
  }
  commit('Other.md')
  assert.equal(git('show','HEAD:'+note),'Edited elsewhere')
  assert.equal(git('show',':'+note),'Edited elsewhere')
  assert.equal(git('diff','--cached','--name-only'),'Staged.md')
  assert.equal(git('show',':Staged.md'),'Staged')
  assert.equal(git('ls-files','.space/pending'),'')
  assert.equal(store.tree().some(e=>e.path.includes('pending')),false)
  assert.equal(journals().length,1)
  commit(note)
  assert.equal(git('show','HEAD:'+note),'Answer')
  assert.equal(git('show','HEAD^:'+note),'Now typing')
  assert.equal(git('diff','--cached','--name-only'),'Staged.md')
  assert.deepEqual(new History(store).rows().map(r=>r.origin),['Codex','You','Codex','External'])
  assert.deepEqual(journals(),[])
})

test('a temporary Git lock delays publication without rolling back disk or discarding retry data',t=>{
  const {store,op,draft,git,write,filename,at,journals}=fixture(t)
  draft('Saved text',op(1))
  write('.git/index.lock','')
  at(interval)
  assert.equal(store.observe(),true)
  assert.match(store.warning,/record version.*locked/)
  assert.throws(()=>store.finishDraft(note,op(1)),/locked/)
  assert.equal(store.read(note)?.toString(),'Saved text')
  assert.equal(git('show','HEAD:'+note),'Plan')
  assert.equal(journals().length,1)
  unlinkSync(filename('.git/index.lock'))
  store.observe()
  assert.equal(store.warning,'')
  assert.equal(git('show','HEAD:'+note),'Saved text')
  store.finishDraft(note,op(1))
  assert.equal(new History(store).rows().length,1)
  assert.deepEqual(journals(),[])
})

test('a staged note cannot be overwritten and does not delay a second note’s deadline',t=>{
  const {store,op,draft,git,at}=fixture(t)
  draft('First',op(1))
  const other = store.openWriter()
  const second = 'draft:'+other+':1'
  store.writeDraft('Other.md',store.revision('Other.md'),'Second',other,second,'hash')
  git('add',note)
  assert.throws(()=>draft('Later',op(3)),/Staged changes/)
  at(interval)
  store.observe()
  assert.match(store.warning,/Staged changes/)
  assert.equal(git('show',':'+note),'First')
  assert.equal(git('show','HEAD:'+note),'Plan')
  assert.equal(git('show','HEAD:Other.md'),'Second')
  git('restore','--staged','--',note)
  store.observe()
  assert.equal(store.warning,'')
  assert.deepEqual(new History(store).rows().map(r=>r.op),[op(1),second])
})

for (const point of ['draft-prepared','draft-replaced','acknowledged','before-ref','after-ref','draft-published']) {
  test('recover exactly once after ' + point,t=>{
    const {store,op,draft,git,crashAt,restart,journals}=fixture(t)
    draft('First',op(1))
    crashAt(point)
    if (point.startsWith('draft-') && point!=='draft-published') {
      assert.throws(()=>draft('Second\r\n京都',op(2)),/Crash/)
      assert.equal(journals().length,2)
    } else {
      draft('Second\r\n京都',op(2))
      if (point!=='acknowledged') assert.throws(()=>store.finishDraft(note,op(2)),/Crash/)
    }
    const expected=point==='draft-prepared'?'First':'Second\r\n京都'
    assert.equal(store.read(note)?.toString(),expected)
    for (let i=0;i<2;i++) {
      const reopened=restart()
      assert.equal(reopened.warning,'')
      assert.equal(reopened.read(note)?.toString(),expected)
      assert.equal(git('show','HEAD:'+note),expected)
      assert.equal(git('status','--porcelain'),'')
      const history=new History(reopened)
      assert.equal(history.rows().length,1)
      assert.equal(history.rows()[0].op,expected==='First'?op(1):op(2))
      assert.deepEqual(history.detail(history.rows()[0].id),[{path:note,before:'Plan\r\n',after:expected}])
      assert.deepEqual(journals(),[])
    }
  })
}

for(const scenario of ['replace','delete','restart','after-ref']) {
  test('retain the acknowledged text before an external change on '+scenario,t=>{
    const {store,op,draft,git,write,filename,crashAt,restart,journals}=fixture(t)
    draft('My edit',op(1))
    store.observe()
    if(scenario==='after-ref') {
      crashAt('after-ref')
      assert.throws(()=>store.finishDraft(note,op(1)),/Crash/)
    }
    if(scenario==='delete') unlinkSync(filename(note))
    else write(note,'Outside')
    const recovered=scenario==='restart'||scenario==='after-ref'?restart():store
    recovered.observe()
    assert.equal(recovered.warning,'')
    assert.equal(recovered.read(note)?.toString(),scenario==='delete'?undefined:'Outside')
    assert.equal(git('show','HEAD^:'+note),'My edit')
    assert.equal(git('status','--porcelain'),'')
    assert.deepEqual(new History(recovered).rows().map(r=>r.origin),['External','You'])
    assert.deepEqual(journals(),[])
  })
}

test('preserve ambiguous recovery records and reject protected paths',t=>{
  const {store,op,draft,write,crashAt,restart,journals,filename}=fixture(t)
  draft('First')
  crashAt('draft-replaced')
  assert.throws(()=>draft('Second',op(2)),/Crash/)
  write(note,'Newer text')
  const ambiguous=restart()
  assert.match(ambiguous.warning,/recovery conflict/)
  assert.equal(ambiguous.read(note)?.toString(),'Newer text')
  assert.equal(journals().length,2)
  const path='.space/pending/draft.json'
  const pending=JSON.parse(readFileSync(filename(path),'utf8'))
  write(path,JSON.stringify({...pending,path:'.space/chats/private.md'}))
  assert.match(restart().warning,/Invalid draft/)
  assert.equal(store.read(note)?.toString(),'Newer text')
})
