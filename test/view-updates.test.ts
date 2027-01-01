import test from 'node:test'
import assert from 'node:assert/strict'
import { viewUpdates } from '../client/view-updates.ts'

function snapshot(paths:string[],index=0,connected=true) {
  return {tree:paths.map(item => {
    const [path,rev='1'] = item.split(':')
    return {path,dir:rev==='dir',rev}
  }),index,connected}
}

test('view updates notify only requested files and public note and folder membership', () => {
  const view = viewUpdates(snapshot(['Old.md','file.csv','other.csv','old:dir','.space/private.png']))
  view.observe('csv',{path:'file.csv'})
  for (const path of ['missing.png','.space/private.png','.space/attachments/shared.png','unrelated.pdf'])
    view.observe('attachment',{path})
  const next = ['New.md','file.csv:2','other.csv:2','missing.png','unrelated.pdf',
    '.space/private.png:2','.space/attachments/shared.png','unrequested.jpg','.space/view.md']
  assert.deepEqual(view.changes(snapshot(next)),{
    paths:['file.csv','missing.png','.space/attachments/shared.png'],notes:[],index:false,reset:false
  })
  view.observe('sources',{})
  view.observe('read',{path:'New.md'})
  const last = ['New.md:2','Report.md','Folder:dir','Saved.view.md','.space:dir','.SPACE/hidden:dir','.space/chats/Test.md']
  assert.deepEqual(view.changes(snapshot(last,1)),{
    paths:['New.md','file.csv','missing.png','.space/attachments/shared.png'],
    notes:['Report.md','Folder'], index:true,reset:false
  })
  assert.deepEqual(view.changes(snapshot([],1,false)).notes,['New.md','Report.md','Folder'])
  assert.equal(view.changes(snapshot(last,1,true)).reset,true)
})

test('a folder watch reports only the affected queries, never paths from the inventory', () => {
  const view = viewUpdates(snapshot([]))
  const privatePaths = ['.space/attachments/shared.png','.SPACE/Settings.json','Incoming/temp.png',
    'Trips/.Git/HEAD','Trips/Saved.VIEW.md','Trips/../Secret','Trips//Hidden']
  view.observe('files',{})
  view.observe('files',{recursive:false})
  view.observe('files',{folder:'Trips',recursive:false})
  view.observe('files',{folder:'Trips'})
  view.observe('files',{folder:'Trip'})
  const empty = {paths:[],notes:[],index:false,reset:false}
  assert.deepEqual(view.changes(snapshot(privatePaths)),empty)
  const root = ['cover.png','Trips:dir','Trips/Incoming:dir']
  assert.deepEqual(view.changes(snapshot(root)),{...empty,folders:{
    direct:new Set(['','Trips']),recursive:new Set(['','Trips'])
  }})
  const nested = [...root,'Trips/Incoming/photo.jpg','Trips/Incoming/report.pdf']
  assert.deepEqual(view.changes(snapshot(nested)),{...empty,folders:{
    direct:new Set(),recursive:new Set(['','Trips'])
  }})
  assert.deepEqual(view.changes(snapshot([...nested,'Trips/more:dir'])),empty)
  assert.deepEqual(view.changes(snapshot([...root,'Trips/photo.jpg'])),{...empty,folders:{
    direct:new Set(['Trips']),recursive:new Set(['','Trips'])
  }})
})

test('metadata and availability affect listings independently of image reads', () => {
  const folder = 'Album', path = 'Album/a.png'
  const album = {path:folder,dir:true,rev:'dir'}
  const image = {path,dir:false,rev:'a',size:3,mtimeMs:1}
  const initial = {...snapshot([]),tree:[album,image]}
  const view = viewUpdates(initial)
  view.observe('files',{folder,recursive:false})
  view.observe('files',{folder})
  view.observe('attachment',{path})
  const both = {direct:new Set([folder]),recursive:new Set([folder])}
  const updated = {...image,mtimeMs:2}
  const metadata = view.changes({...initial,tree:[album,updated]})
  assert.deepEqual(metadata.folders,both)
  assert.deepEqual(metadata.paths,[])
  const replaced = view.changes({...initial,tree:[album,{...updated,rev:'b'}]})
  assert.deepEqual(replaced.folders,both)
  assert.deepEqual(replaced.paths,[path])
  const unreadable = {path:'Album/sub',dir:true,rev:'dir',unavailable:true}
  view.changes(initial)
  for (const tree of [[album,image,unreadable],[album,image]])
    assert.deepEqual(view.changes({...initial,tree}).folders,{direct:new Set(),recursive:new Set([folder])})
  view.changes({...initial,tree:[album]})
  for (const tree of [[{...album,unavailable:true}],[album],[],[album]])
    assert.deepEqual(view.changes({...initial,tree}).folders,both)
})
