import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as flush } from 'node:timers/promises'
import { viewUpdates } from '../client/view-updates.ts'
import { createData, type Refresh } from '../sdk/watch.ts'
import type { Entry } from '../shared/model.ts'

function session(query:Parameters<typeof createData>[0]) {
  const updates = viewUpdates({tree:[],index:0,connected:true})
  const listeners = new Set<(event:Refresh)=>void>()
  const data = createData((name,args) => {
    updates.observe(name,args)
    return query(name,args)
  },listener => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  })
  async function notify(tree:Entry[],index=0,connected=true) {
    const changes = updates.changes({tree,index,connected})
    for (const listener of listeners) listener(structuredClone(changes))
    await flush()
  }
  return {data,notify,listeners}
}

test('one-off reads and watched file lists follow distinct folder scopes', async () => {
  const reads:object[] = []
  const {data,notify} = session(async (name,args) => {
    assert.equal(name,'files')
    reads.push(args)
    return {items:[],errors:[{path:'Album/Bad',message:'Unavailable'}]}
  })
  const result = await data.files.list()
  assert.deepEqual(result.errors,[{path:'Album/Bad',message:'Unavailable'}])
  assert.deepEqual(reads.splice(0),[{folder:'',recursive:true}])

  const album = {folder:'Album',recursive:true}
  const direct = {...album,recursive:false}
  const other = {folder:'Other'}
  let draws = 0
  data.watch({
    load:db => Promise.all([db.files.list(direct),db.files.list({folder:'Album'}),
      db.query('files',other),db.files.list(album)]),
    render([first,second]) {
      draws++
      assert.equal(first.errors.pop()?.path,'Album/Bad')
      assert.equal(second.errors.pop()?.path,'Album/Bad')
    },
    error(reason) { throw reason }
  })
  await flush()
  assert.deepEqual(reads.splice(0),[direct,album,other])
  const files = [{path:'Albums/a.jpg',dir:false,rev:'1'}]
  await notify([...files],1)
  assert.equal(draws,1)
  assert.deepEqual(reads,[])
  files.push({path:'Album/sub/a.png',dir:false,rev:'1'})
  await notify([...files])
  assert.deepEqual(reads.splice(0),[album])
  files.push({path:'Other/a',dir:false,rev:'1'})
  await notify([...files])
  assert.deepEqual(reads.splice(0),[other])
  files.push({path:'Album/a.pdf',dir:false,rev:'2'})
  await notify([...files])
  assert.deepEqual(reads.splice(0),[direct,album])
  assert.equal(draws,4)
  await notify(files,0,false)
  await notify(files)
  assert.deepEqual(reads.splice(0),[direct,album,other])
})

test('a missing folder can appear during a read and old results cannot replace it', async () => {
  const pending = Array.from({length:5},()=>Promise.withResolvers<unknown>())
  const events:string[] = []
  let calls = 0
  const {data,notify,listeners} = session(() => pending[calls++].promise)
  const album = {path:'Album',dir:true,rev:'dir'}
  const watch = data.watch({
    load:db => db.files.list({folder:album.path}),
    render({items}) { events.push(items[0]?.path ?? 'empty') },
    error(error) { events.push(String(error)) }
  })
  await notify([album])
  await notify([])
  pending[2].reject(Error('Missing'))
  await flush()
  await notify([album])
  pending[3].resolve({items:[],errors:[]})
  pending[1].resolve({items:[{path:'stale'}],errors:[]})
  pending[0].reject(Error('stale'))
  await flush()
  await notify([])
  watch.stop()
  pending[4].reject(Error('too late'))
  await notify([album])
  assert.equal(calls,5)
  assert.equal(listeners.size,0)
  assert.deepEqual(events,['Error: Missing','empty'])
})
