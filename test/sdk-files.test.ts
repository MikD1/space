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

test('file listings follow a cursor and discard stale pages on a folder change', async () => {
  const folder = 'Album'
  const first = {at:1,inventory:'first'}, second = {at:1,inventory:'second'}
  const pending = Promise.withResolvers<unknown>()
  const seen:string[][] = []
  let current = first
  const {data,notify} = session(async (action,args) => {
    assert.equal(action,'files')
    assert.equal(args.folder,folder)
    assert.equal(args.limit,1)
    if (!args.cursor) return {items:[{path:current.inventory}],errors:[],next:current}
    if ((args.cursor as typeof first).inventory === first.inventory) return pending.promise
    assert.deepEqual(args.cursor,second)
    return {items:[{path:'last'}],errors:[{path:'Album/Bad',message:'Unavailable'}]}
  })
  data.watch({
    load:db => db.files.list({folder,limit:1}),
    render({items,errors}) { seen.push([...items,...errors].map(file => file.path)) },
    error(reason) { throw reason }
  })
  await flush()
  current = second
  await notify([{path:'Album/added',rev:'1',dir:false}])
  pending.resolve({items:[{path:'stale'}],errors:[]})
  await flush()
  assert.deepEqual(seen,[['second','last','Album/Bad']])
})

test('byte reads decode each page, pin the initial revision and support explicit ranges', async () => {
  const path = 'Reports/May.pdf', ref = {path,rev:'a'}
  const contents = Buffer.from([255,0,45,128,29])
  const calls:object[] = []
  let stale = false
  const {data} = session(async (name,args) => {
    assert.equal(name,'read')
    calls.push(args)
    const offset = Number(args.offset ?? 0)
    const part = contents.subarray(offset,offset + Number(args.length ?? 2))
    const end = offset + part.length
    return {ref:stale && offset ? {...ref,rev:'b'} : ref,size:contents.length,offset,
      base64:part.toString('base64'),next:end < contents.length ? end : undefined}
  })
  const as = 'bytes'
  const whole = await data.files.read({path,as})
  assert.deepEqual(whole,{ref,size:contents.length,offset:0,bytes:Uint8Array.from(contents)})
  assert.deepEqual(calls.splice(0),[{path,as},{...ref,as,offset:2},{...ref,as,offset:4}])
  const part = await data.files.read({...ref,as,offset:1,length:3})
  assert.deepEqual(part,{ref,size:contents.length,offset:1,bytes:Uint8Array.of(0,45,128),next:4})
  stale = true
  await assert.rejects(data.files.read({path,as}),/changed/i)
})

test('stat and read follow missing files, revisions, metadata and reconnects independently', async () => {
  const path = 'Data/readme'
  let file:Entry|undefined
  const requests:string[] = [], draws:string[] = []
  const {data,notify} = session(async (name,args) => {
    requests.push(name)
    assert.deepEqual(args,{path})
    if (!file) throw Error('Missing')
    const {rev,size,mtimeMs} = file
    const ref = {path,rev}
    return name === 'stat' ? {ref,size,mtimeMs} : {ref,size,text:rev}
  })
  data.watch({
    load:db => Promise.all([db.files.stat({path}),db.files.read({path})]),
    render([stat,read]) { draws.push(read.text+' '+stat.mtimeMs) },
    error(reason) { draws.push(String(reason)) }
  })
  await flush()
  assert.deepEqual(requests.splice(0),['stat','read'])
  file = {path,rev:'a',dir:false,size:1,mtimeMs:10}
  await notify([file])
  assert.deepEqual(requests.splice(0),['stat','read'])
  file = {...file,mtimeMs:20}
  await notify([file])
  assert.deepEqual(requests.splice(0),['stat'])
  file = {...file,rev:'b'}
  await notify([file])
  assert.deepEqual(requests.splice(0),['stat','read'])
  await notify([file],0,false)
  await notify([file])
  assert.deepEqual(requests.splice(0),['stat','read'])
  file = undefined
  await notify([])
  assert.deepEqual(draws,['Error: Missing','a 10','a 20','b 20','b 20','Error: Missing'])
})
