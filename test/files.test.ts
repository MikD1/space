import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { Workspace } from '../server/workspace.ts'
import type { Snapshot, Result, Tabs } from '../shared/api.ts'

function setup(t: TestContext, files: Record<string,string|Buffer>) {
  const root = mkdtempSync(join(tmpdir(), 'space-files-'))
  t.after(() => rmSync(root, {force:true,recursive:true}))
  for (const [name,text] of Object.entries(files)) {
    const path = join(root,name)
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,text)
  }
  let app = new Workspace(root)
  const run = <T>(action:string,args:object) => app.execute(action,args,randomUUID(),{window:'test'}) as T
  function commit(action:string,args:object) {
    const result = run<Result>(action,args)
    assert.ok('change' in result)
    return result.change
  }
  const base = (path:string) => app.store.revision(path)
  return {
    root, run, commit, base,
    restart: () => { app = new Workspace(root) },
    read: (path:string) => app.store.read(path),
    move: (path:string,to:string) => commit('move',{path,to,base:base(path)}),
    save: (path:string,text:string) => commit('save',{path,text,base:base(path)}),
    snapshot: () => run<Snapshot>('snapshot',{}),
    tabs: (targets:string[],active:number) => run<Tabs>('saveTabs',{targets,active})
  }
}

test('link and image repairs, icons, tab positions and empty folders follow a single reversible move', t => {
  const pixels = Buffer.from([255,0,254,1])
  const text = '# Paint\r\n[[Inbox/Palette]]\r\n![Photo](board.png)\r\n[Budget](../Budget.pdf)\r\n'
  const outside = '[[Inbox/Paint]] [[Paint]] [[Other/Paint]] ![Photo](Inbox/board.png) `[[Inbox/Paint]]`'
  const w = setup(t, {
    'Inbox/Paint.md':text, 'Other/Paint.md':'# An independent heading',
    'Inbox/Palette.md':'# Palette', 'Budget.pdf':'%PDF', 'Inbox/board.png':pixels, 'Links.md':outside
  })
  w.commit('mkdir',{path:'Inbox/Empty'})
  w.commit('icon',{path:'Inbox',icon:'Palette'})
  const saved = w.tabs(['Inbox/Paint.md','history','Inbox/Paint.md'],2)
  const backup = join(w.root,'.space','tabs.json')
  const before = w.move('Inbox','Other/Colors')
  assert.equal(before.moves?.length,5)
  assert.equal(w.snapshot().history.length,3)
  assert.deepEqual(w.read('Other/Colors/board.png'),pixels)
  assert.equal(w.read('Other/Colors/Empty'),'dir')
  assert.equal(String(w.read('Other/Colors/Paint.md')),text.replace('Inbox/', 'Other/Colors/').replace('../Budget','../../Budget'))
  assert.equal(String(w.read('Links.md')),outside.replace('Inbox/Paint','Other/Colors/Paint').replace('Inbox/board','Other/Colors/board'))
  assert.equal(w.snapshot().icons['Other/Colors'],'Palette')
  const expected = {targets:['Other/Colors/Paint.md','history','Other/Colors/Paint.md'],active:2}
  assert.deepEqual(w.snapshot().tabs,expected)
  writeFileSync(backup,JSON.stringify({...saved,lastMove:null}))
  w.restart()
  assert.deepEqual(w.snapshot().tabs,expected)
  w.save('Later.md','[[Other/Colors/Paint]]')
  w.commit('undo',{id:before.id})
  assert.equal(String(w.read('Inbox/Paint.md')),text)
  assert.equal(String(w.read('Links.md')),outside)
  assert.equal(String(w.read('Later.md')),'[[Inbox/Paint]]')
  assert.deepEqual(w.snapshot().tabs,saved)
  assert.equal(w.snapshot().icons.Inbox,'Palette')
  w.commit('redo',{id:before.id})
  assert.equal(String(w.read('Later.md')),'[[Other/Colors/Paint]]')
  assert.deepEqual(w.snapshot().tabs,expected)
})

test('synced H1, user edits and exact references change together while invalid names stay out', t => {
  const text = '```md\r\n# Ignored\r\n```\r\n# Note ##\r\nBody\r\n'
  const w = setup(t, {
    'Notes/Note.md':text, 'Notes/Used.md':'# Different', 'Index.md':'[[Notes/Note]] [[Note]]'
  })
  const path = 'Notes/Note.md'
  for (const name of ['used','Bad/name','Test?','.hidden','']) {
    assert.throws(() => w.save(path,text.replace('Note ##',name)),/Invalid name|Name already taken/)
    assert.equal(String(w.read(path)),text)
  }
  assert.equal(w.snapshot().history.length,0)
  const accepted = text.replace('Body','Edited body')
  w.save(path,accepted)
  const change = w.save(path,accepted.replace('Note','Renamed').replace('body','paragraph'))
  assert.equal(String(w.read('Index.md')),'[[Notes/Renamed]] [[Note]]')
  assert.equal(w.read(path),null)
  assert.equal(w.snapshot().history.length,2)
  w.commit('undo',{id:change.id})
  assert.equal(String(w.read(path)),accepted)
  w.move(path,'Notes/New.md')
  assert.equal(String(w.read('Notes/New.md')),accepted.replace('Note','New'))
  w.move('Notes/Used.md','Notes/Plan.md')
  assert.equal(String(w.read('Notes/Plan.md')),'# Different')
  w.save('Notes/Plan.md','# Another')
  assert.equal(String(w.read('Notes/Plan.md')),'# Another')
})

test('tab state restores surviving duplicates and next or previous position, with no change events', t => {
  const w = setup(t, {'A.md':'a','B.md':'b','C.md':'c'})
  w.tabs(['A.md','B.md','C.md','C.md'],1)
  rmSync(join(w.root,'B.md'))
  w.restart()
  assert.deepEqual(w.snapshot().tabs,{targets:['A.md','C.md','C.md'],active:1})
  w.tabs(['A.md','C.md'],1)
  rmSync(join(w.root,'C.md'))
  w.restart()
  assert.deepEqual(w.snapshot().tabs,{targets:['A.md'],active:0})
  assert.throws(() => w.tabs(['.space/chats/x.md'],0))
  w.tabs([], -1)
  w.restart()
  assert.deepEqual(w.snapshot().tabs,{targets:[],active:-1})
  assert.equal(w.snapshot().history.length,0)
})

test('panel changes and tab selection survive independent saves and restarts without history', t => {
  const w = setup(t, {'A.md':'a'})
  const panels = {files:false, chat:true, filesWidth:231.5, chatWidth:400, overlay:'chat'}
  w.run('saveTabs',{panels})
  w.restart()
  assert.deepEqual(w.snapshot().tabs,{targets:[],active:-1,panels})
  const tabs = w.tabs(['A.md','blank','A.md'],2)
  w.run('saveTabs',{panels:{chatWidth:0}})
  w.run('saveTabs',{panels:{overlay:null}})
  const updated = {...panels,chatWidth:0,overlay:null}
  w.restart()
  assert.deepEqual(w.snapshot().tabs,{...tabs,panels:updated})
  for (const invalid of [{files:1},{chatWidth:-1},{filesWidth:Infinity},{overlay:'both'},{unknown:true}])
    assert.throws(() => w.run('saveTabs',{panels:invalid}),/Invalid arguments/)
  assert.throws(() => w.run('saveTabs',{...tabs,panels}),/Invalid arguments/)
  w.tabs([],-1)
  assert.deepEqual(w.snapshot().tabs,{targets:[],active:-1,panels:updated})
  assert.equal(w.snapshot().history.length,0)
})

test('panel updates preserve pending moves and invalid local panel data leaves valid tabs intact', t => {
  const w = setup(t, {'Old.md':'text'})
  const path = join(w.root,'.space','tabs.json')
  const tabs = {targets:['Old.md'],active:0}
  writeFileSync(path,JSON.stringify({...tabs,lastMove:null,panels:{chatWidth:'wide'}}))
  assert.deepEqual(w.snapshot().tabs,tabs)
  const {id} = w.move('Old.md','New.md')
  // Simulate interruption between the committed move and replacement of a legacy snapshot.
  writeFileSync(path,JSON.stringify({...tabs,lastMove:null}))
  const panels = {chat:true}
  w.run('saveTabs',{panels})
  w.restart()
  assert.deepEqual(w.snapshot().tabs,{targets:['New.md'],active:0,panels})
  w.commit('undo',{id})
  assert.deepEqual(w.snapshot().tabs,{...tabs,panels})
})

test('numbered uploads keep long names within the byte limit without splitting Unicode characters', t => {
  const folder = '.space/attachments/2026-12/'
  const stem = 'x'.repeat(247)
  const path = folder + stem + '🌳.png'
  const w = setup(t,{[path]:'original'})
  const args = {path,base64:'AQID',onConflict:'rename'}
  const {paths} = w.commit('upload',args)
  assert.deepEqual(paths,[folder + stem + ' 2.png'])
  assert.deepEqual(w.read(paths[0]),Buffer.from([1,2,3]))
  assert.equal(String(w.read(path)),'original')
})

test('deletion preview identifies only verified outside sources, addresses occupied restoration and redo', t => {
  const w = setup(t,{
    'A/X.md':'[[A/Y]]', 'A/Y.md':'text', 'Index.md':'[[A/X]] [[A/Y]]', 'False.md':'[[X]]\n```\n[[A/X]]\n```'
  })
  const data = Buffer.from([0,2,3,7])
  w.commit('upload',{path:'A/sheet.jpg',base64:data.toString('base64')})
  assert.deepEqual(w.read('A/sheet.jpg'),data)
  assert.throws(() => w.commit('upload',{path:'A/Sheet.jpg',base64:'AQID'}),/already taken/)
  assert.throws(() => w.move('A','A/Child'),/itself/)
  const preview = w.run<Result>('delete',{path:'A',base:'dir'})
  assert.ok('token' in preview)
  assert.deepEqual(preview.references,['Index.md'])
  assert.equal(preview.targets.length,4)
  const {id} = w.commit('confirm',{token:preview.token})
  assert.equal(w.read('A'),null)
  mkdirSync(join(w.root,'A'))
  assert.throws(() => w.commit('undo',{id}),/Name already taken/)
  rmSync(join(w.root,'A'),{recursive:true})
  w.commit('undo',{id})
  assert.deepEqual(w.read('A/sheet.jpg'),data)
  const redo = w.run<Result>('redo',{id})
  assert.ok('token' in redo)
  assert.deepEqual(redo.references,['Index.md'])
  assert.deepEqual(w.read('A/sheet.jpg'),data)
})

test('protected destinations and hidden links inside a folder block all replacements', t => {
  const w = setup(t, {'A/X.md':'x','Index.md':'[[A/X]]','Taken/File.md':'x'})
  for (const path of ['.space/assignments','.space/pending','.git','taken','Index.md']) assert.throws(() => w.move('A',path))
  symlinkSync(tmpdir(),join(w.root,'A','outside'))
  assert.throws(() => w.move('A','B'))
  assert.equal(w.read('B'),null)
  assert.equal(String(w.read('Index.md')),'[[A/X]]')
  assert.equal(w.snapshot().history.length,0)
})

test('undo preserves an unrelated unresolved target while repairing references added later', t => {
  const w = setup(t, {
    'Old.md':'# Old', 'Refs.md':'[[Old]] and [[New]]\n', 'Original.md':'[[New]]'
  })
  const {id} = w.move('Old.md','New.md')
  w.save('Refs.md','Prefix\n[[New]] and [[New]]\nAnother [[New]]')
  w.commit('undo',{id})
  assert.equal(String(w.read('Refs.md')),'Prefix\n[[Old]] and [[New]]\nAnother [[Old]]')
  assert.equal(String(w.read('Original.md')),'[[New]]')
  w.commit('redo',{id})
  assert.equal(String(w.read('Refs.md')),'Prefix\n[[New]] and [[New]]\nAnother [[New]]')
})

test('undo does not synchronize a previously independent heading matching a later name', t => {
  const w = setup(t, {'Old.md':'# New\nFirst'})
  const {id} = w.move('Old.md','New.md')
  w.commit('undo',{id})
  assert.equal(String(w.read('Old.md')),'# New\nFirst')
  w.commit('redo',{id})
  assert.equal(String(w.read('New.md')),'# New\nFirst')
})

test('links to bracketed titles survive rename and reversal', t => {
  const w = setup(t, {'Old.md':'# Old','Ref.md':'[[Old]]'})
  const {id} = w.move('Old.md','Plan [A].md')
  assert.deepEqual(w.run('references',{path:'Plan [A].md'}),{references:['Ref.md']})
  w.commit('undo',{id})
  assert.equal(String(w.read('Ref.md')),'[[Old]]')
})

test('undo restores the exact spelling of an image link and preserves appended prose', t => {
  const note = '![My Image](<./My Image.png> "title")'
  const w = setup(t, {'My Image.png':'pixels','Ref.md':note})
  const {id} = w.move('My Image.png','Photo.png')
  w.save('Ref.md',String(w.read('Ref.md')) + '\nAfter')
  w.commit('undo',{id})
  assert.equal(String(w.read('Ref.md')),note + '\nAfter')
})

test('incomplete folder traversal never proves there are no references', async t => {
  const {chmodSync} = await import('node:fs')
  const w = setup(t, {'Top.md':'Hi','Hidden/Link.md':'[[Top]]'})
  const folder = join(w.root,'Hidden')
  chmodSync(folder,0)
  try {
    assert.ok(w.snapshot().tree.some(e => e.path === 'Top.md'))
    assert.throws(() => w.move('Top.md','Moved.md'), /verify links/)
    assert.throws(() => w.run('delete',{path:'Top.md',base:w.base('Top.md')}), /verify links/)
    assert.equal(String(w.read('Top.md')),'Hi')
  } finally { chmodSync(folder,0o700) }
})
