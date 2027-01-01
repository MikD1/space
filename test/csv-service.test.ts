import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { csvLimit } from '../shared/csv.ts'
import { viewOperation, type Binding } from '../shared/bridge.ts'
import { rev } from '../server/store.ts'
import { applyHunks } from '../server/patch.ts'
import { Workspace } from '../server/workspace.ts'
import type { Row } from '../shared/model.ts'
import { local } from './control.ts'

const path = 'Data/Expenses.CSV'
const text = '\ufeffDescription;Amount\r\n"Train; Porto";32,50\r\n"Tea\nand cake";4,80\r\n'
const revision = (text:string) => rev(Buffer.from(text))
const base = revision(text)
const edit = {kind:'set',row:0,column:1,value:'42,50'}
const binding = (action:Binding['action'], args:Binding['args']) =>
  viewOperation({action,args,name:'change',description:'Change the fare'})

test('views read strings and write one exact CSV operation, recover a reply and undo after restart',async t=>{
  const {root,app} = await local(t,{[path]:text})
  const run = (action:string,args:object,op?:string) => app.execute('window',action,args,op)
  const {store,history} = app.workspace
  assert.deepEqual(await run('csv',{path}),{
    path,rev:base,header:['Description','Amount'],rows:[['Train; Porto','32,50'],['Tea\nand cake','4,80']]
  })
  assert.equal(history.rows().length,0)
  assert.deepEqual(binding('open',{path,base}),{action:'open',args:{path,base}})
  const op = binding('editCsv',{path,base,edit})
  const update = () => run(op.action,op.args,'train') as Promise<{change:Row}>
  const {change} = await update()
  const changed = text.replace('32,50','42,50')
  assert.equal(String(store.read(path)),changed)
  assert.deepEqual(await update(),{change})
  assert.equal(change.action,'editCsv')
  assert.deepEqual(history.detail(change.id),[{path,before:text,after:changed}])
  await assert.rejects(run('editCsv',{path,base,edit},'obsolete'),/Refresh/)
  const insert = {kind:'insertRow',row:1,values:['Taxi','09,50']}
  await run('editCsv',{path,base:revision(changed),edit:insert},'insert')
  assert.equal(String(store.read(path)),changed.replace('"Tea','Taxi;09,50\r\n"Tea'))
  await run('editCsv',{path,base:store.revision(path),edit:{kind:'deleteRow',row:1}},'remove')
  assert.equal(String(store.read(path)),changed)
  assert.equal(history.rows().length,3)
  const reopened = new Workspace(root)
  reopened.execute('undo',{id:change.id},'undo',{window:'test'})
  assert.equal(String(store.read(path)),text)
  reopened.execute('redo',{id:change.id},'redo',{window:'test'})
  assert.equal(String(store.read(path)),changed)
})

test('one row update keeps untouched fields and undo restores the entire edit',async t=>{
  const original = '\ufeffDate;Cash;Deposit;Note\r\n2026-02-01;"010";001;"keep me"\n2026-02-02;100;500;last'
  const {app} = await local(t,{[path]:original})
  const {store,history} = app.workspace
  const base = store.revision(path)
  const edit = {kind:'updateRow',row:0,changes:[{column:2,value:'19,50'},{column:1,value:'20'}]}
  const operation = binding('editCsv',{path,base,edit})
  const apply = (id:string) => app.execute('window',operation.action,operation.args,id) as Promise<{change:Row}>
  const {change} = await apply('editText')
  const updated = original.replace('"010";001','"20";19,50')
  assert.equal(String(store.read(path)),updated)
  assert.deepEqual(await apply('editText'),{change})
  await assert.rejects(apply('stale'),/Stale revision/)
  assert.equal(history.rows().length,1)
  assert.deepEqual(history.detail(change.id),[{path,before:original,after:updated}])
  await app.execute('window','undo',{id:change.id},'undo')
  assert.equal(String(store.read(path)),original)
  await app.execute('window','redo',{id:change.id},'redo')
  assert.equal(String(store.read(path)),updated)
})

test('invalid changes reject the whole row before any cell is written',async t=>{
  const {app} = await local(t,{[path]:text})
  const {store,history} = app.workspace
  const cell = {column:0,value:'new name'}
  const request = (changes:unknown[]) => ({path,base,edit:{kind:'updateRow',row:0,changes}})
  for (const changes of [[],[cell,cell],[{...cell,row:1}],[{...cell,column:-1}],Array(1001).fill(cell)]) {
    assert.throws(()=>binding('editCsv',request(changes)))
  }
  for (const change of [{column:2,value:'bad index'},{column:1,value:'\0'},{column:1,value:'💡'.repeat(csvLimit/4)},
    {column:0,value:'duplicate'}]) {
    await assert.rejects(app.execute('window','editCsv',request([cell,change]),'rejected'))
  }
  assert.equal(String(store.read(path)),text)
  assert.equal(history.rows().length,0)
})

test('a view can manage whole CSV files while row edits require a valid shape and current revision',async t=>{
  const files = {[path]:text,'Data.md':text,'.space/attachments/Table.csv':text}
  const {app,put} = await local(t,files)
  const run = (action:string,args:object) => app.execute('window',action,args,'attempt')
  for(const name of ['Data.md','.space/attachments/Table.csv','.SPACE/Hidden.csv','../Escaped.csv','a/.git/x.csv']){
    if (name!=='Data.md') assert.throws(()=>binding('open',{path:name}))
    assert.throws(()=>binding('editCsv',{path:name,base,edit}))
    await assert.rejects(run('csv',{path:name}))
    await assert.rejects(run('editCsv',{path:name,base,edit}))
  }
  assert.throws(()=>binding('open',{path,selection:[0,1]}))
  assert.ok(binding('replace',{path,rev:base,from:{text:'Replacement'}}))
  assert.ok(binding('delete',{path,rev:base}))
  assert.ok(binding('move',{path,rev:base,to:'Note.md'}))
  for(const request of [{...edit,column:-1},{...edit,value:13},{...edit,row:0.1},{...edit,other:1},
    {kind:'deleteColumn',column:1},{kind:'renameColumn',column:0,name:'other'}]){
    assert.throws(()=>binding('editCsv',{path,base,edit:request}))
    await assert.rejects(run('editCsv',{path,base,edit:request}))
  }
  for(const value of [{...edit,value:'\0'},{...edit,value:'\ud800'},{...edit,column:2},
    {kind:'insertRow',row:1,values:['incomplete']},{kind:'deleteRow',row:10}]){
    await assert.rejects(run('editCsv',{path,base,edit:value}))
  }
  const newer = text.replace('32,50','33,00')
  put(path,newer)
  await assert.rejects(run('editCsv',{path,base,edit}),/Stale revision/)
  assert.equal(String(app.workspace.store.read(path)),newer)
  assert.equal(app.workspace.history.rows().length,0)
})

test('CSV draft recovery preserves text and ignores Markdown heading rules',t=>{
  const file = 'Travel.csv', original = '# Travel\nPorto\n'
  const root = mkdtempSync(join(tmpdir(),'space-csv-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  writeFileSync(join(root,file),original)
  const app = new Workspace(root)
  const {store} = app
  const writer = store.openWriter(), op = 'draft:'+writer+':1'
  const draft = '# Abroad\nPorto\n'
  const result = app.execute('writeDraft',{path:file,base:revision(original),text:draft},op,{window:writer})
  assert.deepEqual(result,{pending:op,rev:revision(draft)})
  assert.equal(String(store.read(file)),draft)
  assert.equal(app.history.rows().length,0)
  const restarted = new Workspace(root)
  assert.equal(restarted.history.rows()[0].op,op)
  assert.equal(String(store.read(file)),draft)
})

test('agent saves and patches preserve unrelated field line breaks and publish pending user text',async t=>{
  const file = 'Travel.csv', original = 'Name,Cost\r\n"Tea\nand cake",4\r\nPorto,32\r\n'
  const {app,call,send} = await local(t,{[file]:original})
  const {store} = app.workspace
  const writer = store.openWriter(), op = 'draft:'+writer+':1'
  const draft = original.replace('Tea','Coffee')
  await app.execute(writer,'writeDraft',{path:file,base:revision(original),text:draft},op)
  await send('trip')
  const patch = '*** Begin Patch\n*** Update File: '+file+'\n@@\n "Coffee\n and cake",4\n-Porto,32\n+Lisbon,32\n*** End Patch'
  await call('patch',{base:revision(draft),patch},'city')
  const newPath = 'New.csv'
  await call('create',{path:newPath,from:{text:'key,value\n01,x'}},'new')
  assert.equal(String(store.read(newPath)),'key,value\n01,x')
  assert.equal(String(store.read(file)),draft.replace('Porto','Lisbon'))
  await assert.rejects(call('patch',{base:revision(draft),patch},'stale'))
  await assert.rejects(call('create',{path:newPath,from:{text:'bad'}},'stale2'))
  assert.deepEqual(app.workspace.history.rows().map(r=>r.origin),['Codex','Codex','You'])
})

test('CSV patch replacements preserve breaks within multiline values and keep separate records',()=>{
  const text='Item,Note\r\nFoo,"a\nb"\r\n'
  assert.equal(applyHunks(text,['@@','-Foo,"a','+Bar,"a'],true),text.replace('Foo','Bar'))
  assert.equal(applyHunks('A\rX\nBee',['@@','-X','+'],true),'A\r\n\nBee')
  assert.equal(applyHunks('A\rX\rBee\r',['@@','-X','+Y'],true),'A\rY\rBee\r')
})

test('binary, oversized and protected originals cannot become CSV text through a write',async t=>{
  const large = 'é'.repeat(csvLimit/2+1)
  const bad = {'Binary.csv':Buffer.from([0xff]),'Null.csv':Buffer.from([0]),'Large.csv':large,'.space/attachments/Secret.csv':text}
  const {app} = await local(t,{...bad,[path]:text,'Broken.csv':'Name,Cost\nTrain'})
  const {store} = app.workspace
  const writer = store.openWriter()
  for(const [name,bytes] of Object.entries(bad)){
    const args = {path:name,base:store.revision(name)}
    await assert.rejects(app.execute(writer,'editText',{...args,text:'new'},'editText'))
    await assert.rejects(app.execute(writer,'writeDraft',{...args,text:'new'},'draft:'+writer+':1'))
    await assert.rejects(app.execute(writer,'csv',{path:name}))
    await assert.rejects(app.execute(writer,'editCsv',{...args,edit},'bad'))
    await assert.rejects(app.execute(writer,'patch',{base:args.base,
      patch:'*** Begin Patch\n*** Delete File: '+name+'\n*** End Patch'},'bad'))
    assert.deepEqual(store.read(name),Buffer.from(bytes))
  }
  await assert.rejects(app.execute(writer,'editText',{path,base,text:large},'too-large'))
  await assert.rejects(app.execute(writer,'editCsv',{path,base,edit:{...edit,value:large}},'too-large'))
  await assert.rejects(app.execute(writer,'csv',{path:'Broken.csv'}))
  assert.equal(app.workspace.history.rows().length,0)
  await app.execute(writer,'editText',{path:'Broken.csv',base:store.revision('Broken.csv'),text:'Name,Cost\nTrain,23'},'fix')
  assert.equal(String(store.read('Broken.csv')),'Name,Cost\nTrain,23')
})

test('CSV undo preserves later edits on another record and keeps altered or ambiguous records',async t=>{
  const original = 'Item,Cost\nTrain,32\n"Coffee\nand milk",4'
  const {app} = await local(t,{[path]:original})
  const {store,history} = app.workspace
  let counter = 0
  const run = async (action:string,args:object) =>
    (await app.execute('window',action,args,'step'+counter++) as {change:Row}).change.id
  const replace = (text:string)=>run('editText',{path,base:store.revision(path),text})
  const change = ()=>run('editCsv',{path,base:store.revision(path),edit:{...edit,value:'42'}})
  const id = await change()
  const later = original.replace(',4',',6')
  await replace(later.replace('32','42'))
  await run('undo',{id})
  assert.equal(String(store.read(path)),later)
  await run('redo',{id})
  assert.equal(String(store.read(path)),later.replace('32','42'))
  for (const updated of ['Item,Cost\nTrain,420\nCoffee,6','Item,Cost\nTrain,42\nTrain,42','Different,Header\nTrain,42']) {
    await replace(original)
    const changed = await change()
    await replace(updated)
    await run('undo',{id:changed})
    assert.equal(String(store.read(path)),updated)
    assert.equal(history.rows().find(row=>row.id===changed)?.state,'Kept')
  }
  await replace('Item\n\n')
  const fill = await replace('Item\nTrain\n')
  await replace('Item\nTrain')
  await run('undo',{id:fill})
  assert.equal(String(store.read(path)),'Item\nTrain')
  assert.equal(history.rows().find(row=>row.id===fill)?.state,'Kept')
})
