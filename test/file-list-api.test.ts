import test from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, linkSync, mkdirSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { FileListResult, Snapshot } from '../shared/api.ts'
import { local } from './control.ts'

test('files lists metadata for all file types without loading their contents',async t => {
  const {root,app,put,call,send} = await local(t)
  const photo = 'Italy/Map #1.JpG'
  put(photo,'🧭')
  utimesSync(join(root,photo),100,150)
  put('Italy/Route.md','# Trip')
  put('Italy/Ticket.PDF','ticket')
  put('Italy/Stops.CSV','City\nRome')
  put('Italy/Archive.tar.GZ','data')
  put('Italy/No extension','unknown')
  put('Italy/Day 1/Map #1.JpG','copy')
  put('Italy 2/Map #1.JpG','sibling')
  put('Home.md','# Home')
  const list = (args:object) => app.execute('local','files',args) as Promise<FileListResult>
  const store = app.workspace.store
  const reads = [t.mock.method(store,'tree'),t.mock.method(store,'revision'),t.mock.method(store,'read')]
  const direct = await list({folder:'Italy',recursive:false})
  assert.deepEqual(direct.errors,[])
  assert.deepEqual(direct.items.map(item => [item.name,item.type,item.extension]),[
    ['Archive.tar.GZ','other','gz'],['Map #1.JpG','image','jpg'],['No extension','other',''],
    ['Route.md','note','md'],['Stops.CSV','csv','csv'],['Ticket.PDF','pdf','pdf']
  ])
  assert.deepEqual(direct.items[1],{path:photo,name:'Map #1.JpG',type:'image',extension:'jpg',size:4,mtimeMs:150000})
  const all = await list({folder:'Italy'})
  assert.equal(all.items.length,7)
  assert.deepEqual(all.items.filter(item => item.name === 'Map #1.JpG').map(item => item.path),
    ['Italy/Day 1/Map #1.JpG',photo])
  assert.equal((await list({})).items.length,9)
  assert.deepEqual((await list({recursive:false})).items.map(item => item.path),['Home.md'])
  for (const read of reads) {
    assert.equal(read.mock.callCount(),0)
    read.mock.restore()
  }
  assert.deepEqual(app.workspace.history.rows(),[])
  await send('list')
  const [action] = await call('actions',{names:['files']}) as {requiresOperationId:boolean,args:{required?:string[]}}[]
  assert.equal(action.requiresOperationId,false)
  assert.equal(action.args.required,undefined)
  assert.deepEqual(await call('files',{folder:'Italy'}),all)
})

test('files enforces the same public boundary for root walks and explicit requests',async t => {
  const {root,app,put} = await local(t,{'Trip/Incoming/Ok.png':'ok','Trip/Gallery.VIEW.md':'view',
    'Incoming/temp.jpg':'temp','.space/attachments/photo.png':'known','.SpAcE/private/file.txt':'hidden'})
  put('Trip/.Git/private','private')
  put('Trip/bad\\name','bad')
  put('Trip/hard','linked')
  linkSync(join(root,'Trip/hard'),join(root,'Trip/alias'))
  symlinkSync('.space',join(root,'Alias'))
  symlinkSync('Incoming/Ok.png',join(root,'Trip/Link'))
  mkdirSync(join(root,'Empty'))
  const list = (folder:string) => app.execute('local','files',{folder}) as Promise<FileListResult>
  for (const folder of ['','Trip','Trip/Incoming']) {
    const result = await list(folder)
    assert.deepEqual(result.errors,[])
    assert.deepEqual(result.items.map(item => item.path),['Trip/Incoming/Ok.png'])
  }
  assert.deepEqual(await list('Empty'),{items:[],errors:[]})
  for (const folder of ['.git','Trip/.Git','.space','.space/attachments','.SpAcE/private','Incoming',
    'Incoming/folder','/Trip','Trip/','Trip//Incoming','./Trip','Trip/../Trip','Trip\\Incoming','Trip/\n'])
    await assert.rejects(list(folder),/Invalid arguments for files/)
  for (const folder of ['Missing','Trip/Incoming/Ok.png','Alias','Alias/attachments'])
    await assert.rejects(list(folder),{message:'Folder unavailable.'})
  for (const args of [{path:'Trip'},{recursive:1},{folder:null}])
    await assert.rejects(app.execute('local','files',args),/Invalid arguments for files/)
})

test('malformed filenames cannot duplicate a real file or folder containing the replacement character',async t => {
  const {root,app,put} = await local(t,{'Trip/\uFFFD.jpg':'image','Trip/\uFFFD/Note.md':'text'})
  const raw = Buffer.concat([Buffer.from(join(root,'Trip')+'/'),Buffer.from([0xff])])
  mkdirSync(raw)
  writeFileSync(Buffer.concat([raw,Buffer.from('.jpg')]),'invalid name')
  const {items,errors} = await app.execute('local','files',{folder:'Trip'}) as FileListResult
  assert.deepEqual(errors,[])
  assert.deepEqual(items.map(item => item.path).sort(),['Trip/\uFFFD.jpg','Trip/\uFFFD/Note.md'])
})

test('browser inventory reports modification time even when content stays the same',async t => {
  const path = 'Trip/Image.png'
  const {root,app} = await local(t,{[path]:'image'})
  const entry = async () => (await app.execute('local','snapshot',{}) as Snapshot).tree.find(e => e.path === path)!
  const before = await entry()
  utimesSync(join(root,path),1,2)
  assert.equal(app.workspace.store.observe(),true)
  assert.deepEqual(await entry(),{path,rev:before.rev,dir:false,size:5,mtimeMs:2000})
  assert.deepEqual(app.workspace.history.rows(),[])
})

test('an inaccessible entry leaves siblings usable and empty folder access changes notify watchers', {
  skip:process.getuid?.() === 0 && 'Root has access to mode 000 files'
},async t => {
  const {root,app} = await local(t,{'Trip/readable':'ok','Trip/private':'text'})
  const dir = join(root,'Trip/Locked'), file = join(root,'Trip/private')
  mkdirSync(dir)
  const list = (folder:string,recursive=true) => app.execute('local','files',{folder,recursive}) as Promise<FileListResult>
  const locked = async () => (await app.execute('local','snapshot',{}) as Snapshot).tree.find(e => e.path === 'Trip/Locked')!
  const store = app.workspace.store
  store.observe()
  try {
    chmodSync(dir,0)
    assert.equal(store.observe(),true)
    assert.equal((await locked()).unavailable,true)
    await assert.rejects(list('Trip/Locked'),{message:'Folder unavailable.'})
    chmodSync(file,0)
    const partial = await list('Trip')
    assert.deepEqual(partial.items.map(item => item.name),['readable'])
    assert.deepEqual(partial.errors,[
      {path:'Trip/Locked',message:'Folder unavailable.'},{path:'Trip/private',message:'File unavailable.'}
    ])
    assert.deepEqual((await list('Trip',false)).errors,[partial.errors[1]])
    store.observe()
    chmodSync(dir,0o700)
    assert.equal(store.observe(),true)
    assert.equal((await locked()).unavailable,undefined)
    assert.deepEqual(await list('Trip/Locked'),{items:[],errors:[]})
  } finally {
    chmodSync(dir,0o700)
    chmodSync(file,0o600)
  }
})
