import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { csvLimit, parseCsv } from '../shared/csv.ts'
import { csvLinkTarget, csvLinks } from '../shared/csv-links.ts'
import { Workspace } from '../server/workspace.ts'
import type { Result } from '../shared/api.ts'

function setup(t:TestContext, files:Record<string,string|Buffer>) {
  const root = mkdtempSync(join(tmpdir(),'space-csv-links-'))
  t.after(() => rmSync(root,{recursive:true,force:true}))
  const put = (path:string, data:string|Buffer) => {
    mkdirSync(dirname(join(root,path)),{recursive:true})
    writeFileSync(join(root,path),data)
  }
  for (const [path,data] of Object.entries(files)) put(path,data)
  let app = new Workspace(root)
  const run = (action:string,args:object) => app.execute(action,args,randomUUID(),{window:'test'})
  const commit = (action:string,args:object) => {
    const result = run(action,args) as Result
    assert.ok('change' in result)
    return result.change
  }
  const base = (path:string) => app.store.revision(path)
  return {
    root, put, run, commit, base, read:(path:string) => app.store.read(path),
    restart:() => { app = new Workspace(root) },
    move:(path:string,to:string) => commit('move',{path,to,rev:base(path)}),
    save:(path:string,text:string) => commit('editText',{path,text,base:base(path)})
  }
}

test('CSV file links use literal relative names in data cells and stay inside allowed paths',() => {
  const source = 'Travel/Trips.CSV'
  const value = './Places/Porto %20 #1, "map".md'
  const cover = '../.space/attachments/2026-12/Board.webp'
  const data = parseCsv('./Heading.md,,\r\n"one\ntwo","./Places/Porto %20 #1, ""map"".md",\r\n,,'.concat(cover))
  assert.deepEqual([...csvLinks(source,data)],[
    {row:0,column:1,value,target:'Travel/Places/Porto %20 #1, "map".md'},
    {row:1,column:2,value:cover,target:'.space/attachments/2026-12/Board.webp'}
  ])
  assert.equal(csvLinkTarget(source,'./Places/../Ticket.pdf#page=2'),'Travel/Ticket.pdf#page=2')
  for (const cell of ['','.', '..', '../', './', './a//x', './a/..','./broken/','/a',' ./a','foo.csv',
    'link ./A.md','[x](./A.md)','./a\n./b','./a\\b','./a\0','./\ud800','../../outside','../.git/config',
    './.GiT/../x','../.SPACE/attachments/x','../.space/settings.json','../.space/views/a/view.md',
    '../.space/chats/../attachments/x','../.space/attachments/../pending/draft.json']) {
    assert.equal(csvLinkTarget(source,cell),undefined,cell)
  }
  for (const path of ['.space/attachments/Trips.csv','../Trips.csv','Table.md'])
    assert.equal(csvLinkTarget(path,'./A.md'),undefined)
})

test('move and delete scans count referring tables once and preserve skipped and unrelated bytes',t => {
  const path = 'Travel/Trips.csv', cover = '.space/attachments/Map #1.webp'
  const text = '\ufeff../.space/attachments/Map #1.webp;Cover;Also\r\n"line\n2";../.space/attachments/Map #1.webp;"../.space/attachments/Map #1.webp"\rplain;Map #1.webp;[image](../.space/attachments/Map #1.webp)'
  const cell = './.space/attachments/Map #1.webp'
  const skipped = {
    'Binary.csv':Buffer.from([0xff]), 'Null.csv':'Name\n'+cell+'\n\0',
    'Broken.csv':'Name\n'+cell+'\n"oops', 'Large.csv':'Name\n'+cell+'\n'+'x'.repeat(csvLimit),
    'Wide.csv':'Name\n'+cell+'\n'+'x\n'.repeat(100_000),
    '.space/Data.csv':'Name\n./attachments/Map #1.webp',
    'Plain.csv':'"'+cell+'"\n[[Map #1]]\n[image](.space/attachments/Map #1.webp)'
  }
  const w = setup(t,{[path]:text,[cover]:'pixels',...skipped})
  symlinkSync(join(w.root,path),join(w.root,'Travel/Alias.csv'))
  assert.deepEqual(w.run('references',{path:cover}),{references:[path]})
  const preview = w.run('delete',{path:cover,rev:w.base(cover)}) as Result
  assert.ok('token' in preview)
  assert.deepEqual(preview.references,[path])
  w.put(path,'Cover\nNone')
  assert.throws(() => w.run('confirm',{token:preview.token}),/review again/)
  w.put(path,text)
  const {id} = w.move(cover,'Travel/Map; #2.webp')
  const moved = text.replace(';../.space/attachments/Map #1.webp;"../.space/attachments/Map #1.webp"',
    ';"./Map; #2.webp";"./Map; #2.webp"')
  assert.equal(String(w.read(path)),moved)
  for (const [file,original] of Object.entries(skipped)) assert.deepEqual(w.read(file),Buffer.from(original))
  w.restart()
  w.commit('undo',{id})
  assert.equal(String(w.read(path)),text)
  w.commit('redo',{id})
  assert.equal(String(w.read(path)),moved)
  w.put(path,'Cover\n../.space/attachments/Map #1.webp')
  assert.deepEqual(w.run('references',{path:'Travel/Map; #2.webp'}),{references:[]})
})

test('folder moves rebase inbound, outbound and self links while leaving missing files and folders alone',t => {
  const path = 'Inbox/Trips.csv'
  const text = 'Name,File\r\n01,./Here.md\r\n02,"../Other/A #1.md"\n03,../Missing.md\n04,./Trips.csv\n05,../Other\n06,../Inbox/Here.md'
  const outside = 'File\n./Inbox/Here.md\n./Inbox/Trips.csv\n./Inbox'
  const w = setup(t,{[path]:text,'Inbox/Here.md':'# Here','Other/A #1.md':'A','Outside.csv':outside})
  assert.deepEqual(w.run('references',{path:'Inbox'}),{references:[path,'Outside.csv']})
  const preview = w.run('delete',{path:'Inbox',rev:'dir'}) as Result
  assert.ok('token' in preview)
  assert.deepEqual(preview.references,['Outside.csv'])
  const {id} = w.move('Inbox','Archive/Old')
  const moved = text.replace('../Other/A','../../Other/A').replace('../Inbox/Here.md','./Here.md')
  assert.equal(String(w.read('Archive/Old/Trips.csv')),moved)
  assert.equal(String(w.read('Outside.csv')),outside.replaceAll('./Inbox/','./Archive/Old/'))
  const next = w.move('Archive/Old/Trips.csv','Other/Index.csv')
  assert.equal(String(w.read('Other/Index.csv')),moved.replaceAll('./Here.md','../Archive/Old/Here.md')
    .replace('../../Other/A','./A').replace('./Trips.csv','./Index.csv'))
  w.commit('undo',{id:next.id})
  assert.equal(String(w.read('Archive/Old/Trips.csv')),moved)
  w.commit('undo',{id})
  assert.equal(String(w.read(path)),text)
  assert.equal(String(w.read('Outside.csv')),outside)
})

test('undo preserves missing links that now resolve and repairs links added after a heading rename',t => {
  const path = 'List.csv', original = 'Title,File\nFirst,./Old.md\nSecond,./New.md'
  const untouched = 'File\n./New.md'
  const w = setup(t,{[path]:original,'Other.csv':untouched,'Old.md':'# Old'})
  const {id} = w.save('Old.md','# New')
  const moved = original.replace('./Old','./New')
  assert.equal(String(w.read(path)),moved)
  const later = moved.replace('First','Changed')+'\nLater,./New.md'
  w.save(path,later)
  w.commit('undo',{id})
  assert.equal(String(w.read(path)),original.replace('First','Changed')+'\nLater,./Old.md')
  assert.equal(String(w.read('Other.csv')),untouched)
  w.commit('redo',{id})
  assert.equal(String(w.read(path)),later)
})

test('undoing a table move leaves original missing links intact and rebases new records',t => {
  const path = 'A/Refs.csv', next = 'B/Refs.csv'
  const original = 'File\n./X.md\n./Y.md'
  const w = setup(t,{[path]:original,'A/X.md':'X','B/Y.md':'Y'})
  const {id} = w.move(path,next)
  const moved = 'File\n../A/X.md\n./Y.md'
  assert.equal(String(w.read(next)),moved)
  w.save(next,moved+'\n./Y.md')
  w.commit('undo',{id})
  assert.equal(String(w.read(path)),original+'\n../B/Y.md')
  w.commit('redo',{id})
  assert.equal(String(w.read(next)),moved+'\n./Y.md')
})

test('a later table rename or folder move preserves link identity on undo and redo',t => {
  const original = 'Title,Path\nA,./Old.md\nB,./New.md'
  const w = setup(t,{'Refs.csv':original,'Data/Refs.csv':original.replaceAll('./','../'),'Old.md':'# Old'})
  const {id} = w.move('Old.md','New.md')
  w.move('Refs.csv','More.csv')
  w.move('Data','Archive/Data')
  w.commit('create',{path:'Refs.csv',from:{text:'Title,Path\nB,./New.md'}})
  w.restart()
  w.commit('undo',{id})
  assert.equal(String(w.read('More.csv')),original)
  assert.equal(String(w.read('Refs.csv')),'Title,Path\nB,./Old.md')
  assert.equal(String(w.read('Archive/Data/Refs.csv')),original.replaceAll('./','../../'))
  w.move('More.csv','Again.csv')
  w.commit('redo',{id})
  const moved = original.replace('Old.md','New.md')
  assert.equal(String(w.read('Again.csv')),moved)
  assert.equal(String(w.read('Archive/Data/Refs.csv')),moved.replaceAll('./','../../'))
  w.commit('undo',{id})
  assert.equal(String(w.read('Again.csv')),original)
})

test('after row deletion an unchanged record keeps its own link history',t => {
  const header = 'File,Title\n'
  const w = setup(t,{'Old.md':'# Old',
    'One.csv':header+'./New.md,A\n./Old.md,B',
    'Two.csv':header+'./Old.md,A\n./New.md,B'})
  const {id} = w.move('Old.md','New.md')
  for (const path of ['One.csv','Two.csv']) w.save(path,header+'./New.md,B')
  w.commit('undo',{id})
  assert.equal(String(w.read('One.csv')),header+'./Old.md,B')
  assert.equal(String(w.read('Two.csv')),header+'./New.md,B')
  w.commit('redo',{id})
  for (const path of ['One.csv','Two.csv']) assert.equal(String(w.read(path)),header+'./New.md,B')
})

test('a recreated table does not inherit unresolved links from its former occupant',t => {
  const path = 'Refs.csv'
  const w = setup(t,{'Old.md':'# Old',[path]:'File,Title\n./New.md,A'})
  const {id} = w.move('Old.md','New.md')
  const preview = w.run('delete',{path,rev:w.base(path)}) as Result
  assert.ok('token' in preview)
  w.commit('confirm',{token:preview.token})
  w.commit('create',{path,from:{text:'File,Title\n./New.md,X'}})
  w.commit('undo',{id})
  assert.equal(String(w.read(path)),'File,Title\n./Old.md,X')
  w.commit('redo',{id})
  assert.equal(String(w.read(path)),'File,Title\n./New.md,X')
})

test('oversize repairs fail before changing any files and invalid tables move intact',t => {
  const original = 'File\n./A.md\n' + 'x'.repeat(csvLimit-12)
  const broken = Buffer.from([255,0,1])
  const w = setup(t,{'A.md':'# A','List.csv':original,'Broken.csv':broken})
  assert.throws(() => w.move('A.md','Longer name.md'),/1 MiB|size limit/)
  assert.equal(w.read('Longer name.md'),null)
  assert.equal(String(w.read('A.md')),'# A')
  assert.equal(String(w.read('List.csv')),original)
  const {id} = w.move('Broken.csv','Elsewhere/Binary.csv')
  assert.deepEqual(w.read('Elsewhere/Binary.csv'),broken)
  w.commit('undo',{id})
  assert.deepEqual(w.read('Broken.csv'),broken)
})
