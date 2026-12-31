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
