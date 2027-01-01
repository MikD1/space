import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as flush } from 'node:timers/promises'
import { createData, type Refresh } from '../sdk/watch.ts'

function session(query:Parameters<typeof createData>[0]) {
  const listeners = new Set<(event:Refresh)=>void>()
  const data = createData(query, listener => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  })
  async function notify(change:Partial<Refresh>) {
    for (const listener of listeners) listener({paths:[],notes:[],index:false,reset:false,...change})
    await flush()
  }
  return {data,notify,listeners}
}

test('note collections walk a folder in source order and report individual read failures', async () => {
  const paths = Array.from({length:11},(_,i) => 'Health/Records/' + i + '.md')
  let busy = 0, peak = 0
  const {data} = session(async (name,{path}) => {
    if (name === 'sources') return {notes:['Health/Profile.md','Healthcare/Other.md',...paths]}
    assert.equal(name,'read')
    peak = Math.max(peak,++busy)
    if (path === paths[0]) await flush()
    await flush()
    busy--
    if (path === paths[4]) throw Error('Unreadable file')
    return {ref:{path,rev:'1'},text:'Note',size:4}
  })
  assert.deepEqual(await data.notes.list({folder:'Health',recursive:false}),{
    items:[{path:'Health/Profile.md'}],errors:[]
  })
  assert.equal(peak,0)
  const {items,errors} = await data.notes.list({folder:'Health/Records',text:true})
  assert.deepEqual(items,paths.filter(p=>p!==paths[4]).map(path=>({path,text:'Note',rev:'1'})))
  assert.deepEqual(errors,[{path:paths[4],message:'Unreadable file'}])
  assert.ok(peak > 1 && peak <= 5)
})

test('folder membership, content and index changes invalidate independent reads', async () => {
  const folder = 'Health/Records'
  const a = folder+'/A.md', b = folder+'/2026/B.md'
  const files = new Map([[a,'old']])
  const reads:string[] = []
  const coverage = {partial:false,indexing:false,indexed:1,total:1,skipped:[]}
  const {data,notify} = session(async (name,args) => {
    if (name === 'read') {
      const path = String(args.path)
      reads.push(path)
      return {ref:{path,rev:'1'},text:files.get(path),size:files.get(path)?.length}
    }
    reads.push(name)
    if (name === 'sources') return {notes:[...files.keys()]}
    assert.equal(name,'tasks')
    assert.deepEqual(args.filters,{folder:'Health',date:'Any date',status:'All tasks',group:'Note'})
    if (args.cursor === undefined) {
      return {items:[{text:'A'}],coverage:{...coverage,partial:true,indexing:true,skipped:['a']},next:200}
    }
    assert.equal(args.cursor,200)
    return {items:[{text:'B'}],coverage:{...coverage,partial:true,skipped:['a','b']}}
  })
  const draws:string[][] = []
  data.watch({
    load:async db => Promise.all([db.notes.list({folder,text:true}),db.tasks.list({folder:'Health'})]),
    render([notes,tasks]) {
      assert.deepEqual(tasks.coverage,{...coverage,partial:true,indexing:true,skipped:['a','b']})
      assert.deepEqual(tasks.items.map(t=>t.text),['A','B'])
      draws.push(notes.items.map(note=>note.text!))
    },
    error(reason) { throw reason }
  })
  await flush()
  assert.deepEqual(reads.splice(0).sort(),[a,'sources','tasks','tasks'].sort())
  files.set(a,'new')
  await notify({paths:[a]})
  assert.deepEqual(reads.splice(0),[a])
  await notify({notes:['Health/Other.md'],paths:['Unknown.md']})
  assert.deepEqual(reads,[])
  files.set(b,'second')
  await notify({notes:[b]})
  assert.deepEqual(reads.splice(0),['sources',b])
  await notify({index:true})
  assert.deepEqual(reads.splice(0),['tasks','tasks'])
  files.delete(a)
  await notify({notes:[a],paths:[a]})
  assert.deepEqual(reads.splice(0),['sources'])
  await notify({paths:[a]})
  assert.deepEqual(reads,[])
  assert.deepEqual(draws,[['old'],['new'],['new','second'],['new','second'],['second']])
})

test('a watched CSV load reuses only current sources and follows a cover selected at runtime', async () => {
  const paths = ['Books.csv','Series.csv','Movies.csv']
  let cover = 'old.png'
  const reads:string[] = [], draws:string[] = []
  const {data,notify} = session(async (name,args) => {
    const path = String(args.path)
    reads.push(path)
    if (name === 'attachment') return {path}
    return {path,rev:'1',header:['cover'],rows:[['./'+cover]]}
  })
  const watch = data.watch({
    async load(db) {
      const [books] = await Promise.all([...paths,paths[0]].map(path=>db.csv.open(path)))
      const path = db.csv.link(books.rows[0],'cover')
      return await db.query('attachment',{path}) as {path:string}
    },
    render(value) {
      draws.push(value.path)
      value.path = 'Modified by view'
    },
    error(reason) { throw reason }
  })
  await flush()
  assert.deepEqual(reads.splice(0),[...paths,'old.png'])
  await notify({index:true,notes:true,paths:['Other.csv']})
  assert.deepEqual(reads,[])
  await notify({paths:['Movies.csv']})
  assert.deepEqual(reads.splice(0),['Movies.csv'])
  cover = 'new.png'
  await notify({paths:['Books.csv']})
  assert.deepEqual(reads.splice(0),['Books.csv','new.png'])
  await notify({paths:['old.png']})
  assert.deepEqual(reads,[])
  await notify({paths:['new.png']})
  assert.deepEqual(reads.splice(0),['new.png'])
  assert.deepEqual(draws,['old.png','old.png','new.png','new.png'])
  await watch.refresh()
  assert.deepEqual(reads.splice(0),[...paths,'new.png'])
  await notify({reset:true})
  assert.deepEqual(reads.splice(0),[...paths,'new.png'])
})

test('pending reads, errors and subscriptions belong only to the current load', async () => {
  const pending = Array.from({length:6},()=>Promise.withResolvers<string>())
  const events:string[] = []
  let count = 0
  const {data,notify,listeners} = session(() => pending[count++].promise)
  const path = 'Note.md'
  const watch = data.watch({
    load:db => db.query('read',{path}),
    render(value) { events.push(String(value)) },
    error(error) { events.push(String(error)) }
  })
  await notify({paths:[path]})
  await notify({paths:[path]})
  pending[2].resolve('current')
  pending[0].resolve('old')
  pending[1].reject(Error('stale'))
  await flush()
  assert.deepEqual(events,['current'])
  await notify({paths:[path]})
  pending[3].reject(Error('missing'))
  await flush()
  await notify({paths:[path]})
  pending[4].resolve('restored')
  await flush()
  await notify({paths:[path]})
  watch.stop()
  assert.equal(listeners.size,0)
  pending[5].resolve('too late')
  await notify({reset:true})
  assert.equal(count,6)
  assert.deepEqual(events,['current','Error: missing','restored'])
})

test('removing a collection stops its outstanding workers before they read more files', async () => {
  const paths = Array.from({length:10},(_,i) => 'Records/'+i+'.md')
  const gate = Promise.withResolvers<void>()
  let notes = paths, reads = 0
  const draws:number[] = []
  const {data,notify} = session(async (name,{path}) => {
    if (name === 'sources') return {notes}
    reads++
    await gate.promise
    return {ref:{path,rev:'1'},text:'Note',size:4}
  })
  data.watch({
    load:db => db.notes.list({folder:'Records',text:true}),
    render({items}) { draws.push(items.length) },
    error(reason) { throw reason }
  })
  await flush()
  assert.equal(reads,5)
  notes = []
  await notify({notes:paths,paths})
  gate.resolve()
  await flush()
  assert.equal(reads,5)
  assert.deepEqual(draws,[0])
})
