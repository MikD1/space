import test from 'node:test'
import assert from 'node:assert/strict'
import { createCsv, createCsvSave } from '../sdk/csv.ts'
import type { Binding } from '../shared/bridge.ts'

const path = 'Media/data/Books.csv'
const table = {
  path,rev:'base',
  header:['cover','title','rating','comment','path','__proto__','extra','extra'],
  rows:[
    ['','Zeta','5','','A','001','a','b'],
    ['../Covers/A %20 #1.png','Alpha','4','Review','B','002','c','d']
  ]
}

test('named CSV records retain their file, source index and revision through sorting',async()=>{
  const csv = createCsv(async (action,args) => {
    assert.equal(action,'csv')
    assert.deepEqual(args,{path})
    return table
  })
  const books = await csv.open(path,{required:['title','cover']})
  const [book,other] = books.rows.sort((a,b)=>a.title!.localeCompare(b.title!))
  assert.equal(book.title,'Alpha')
  assert.equal(book.author,undefined)
  assert.equal(book.path,'B')
  assert.equal(book.__proto__,'002')
  assert.equal(book.constructor,undefined)
  assert.equal(book.extra,undefined)
  assert.equal(other.comment,'')
  assert.equal(csv.link(other,'cover'),undefined)
  assert.equal(csv.link(book,'optional'),undefined)
  assert.equal(csv.link(book,'cover'),'Media/Covers/A %20 #1.png')
  assert.throws(()=>csv.link(book,'title'),/invalid file link/)
  assert.throws(()=>csv.link(book,'extra'),/repeated column/)
  assert.deepEqual(csv.source(book),{path,rev:'base',row:1})
  assert.throws(()=>csv.source({...book}),/original row/)
  assert.equal(csv.update(book,{title:'Alpha'}),undefined)
  assert.deepEqual(csv.update(book,{comment:'Revised',title:'New',rating:'4'}),{
    path,base:'base',edit:{kind:'updateRow',row:1,changes:[{column:3,value:'Revised'},{column:1,value:'New'}]}
  })
  assert.throws(()=>csv.update(book,{extra:'x'}),/repeated column/)
  assert.throws(()=>csv.update(book,{author:'x'}),/missing column/)
  assert.throws(()=>csv.update(book,{comment:'\0'}),/expected text/)
  await assert.rejects(csv.open(path,{required:['author']}),/Books.csv: missing column "author"/)
  await assert.rejects(csv.open(path,{required:['extra']}),/Books.csv: repeated column "extra"/)
})

async function form() {
  const csv = createCsv(async ()=>table)
  const [item] = (await csv.open(path)).rows
  const actions = new Map<string,Binding>()
  actions.set('open',{name:'open',action:'open',description:'Source',args:{path}})
  const pending:ReturnType<typeof Promise.withResolvers<void>>[] = []
  const errors:unknown[] = []
  const invoked:string[] = []
  const updates:((paths:ReadonlySet<string> | undefined)=>void)[] = []
  const done = Promise.withResolvers<void>()
  const control = createCsvSave({
    actions, current:()=>true, onError:error=>errors.push(error),
    holdDraft:()=>()=>{},
    publish:()=> {
      const result = Promise.withResolvers<void>()
      pending.push(result)
      return result.promise
    },
    invoke:async (_,name)=>{invoked.push(name); await done.promise},
    subscribeFiles:callback=>{updates.push(callback); return ()=>updates.splice(updates.indexOf(callback),1)},
    query:async()=>({...table,rev:'newer'})
  })
  const button = new EventTarget() as HTMLButtonElement
  const input = new EventTarget() as HTMLInputElement
  input.value = ''
  const draft = control('save',item,{button,input,description:'Save',values:()=>({comment:input.value})})
  const type = (value:string)=>{input.value = value; input.dispatchEvent(new Event('input'))}
  return {actions,button,input,type,draft,pending,updates,done,invoked,errors}
}

test('the latest published values alone enable Save and its click invokes once',async()=>{
  const {button,actions,type,input,pending,invoked,done,updates,errors} = await form()
  assert.equal(button.disabled,true)
  type('first')
  type('second')
  pending[0].resolve()
  await pending[0].promise
  assert.equal(button.disabled,true)
  pending[1].resolve()
  await pending[1].promise
  assert.equal(button.disabled,false)
  input.value = 'changed without an event'
  button.dispatchEvent(new Event('click'))
  assert.equal(button.disabled,true)
  assert.equal(invoked.length,0)
  pending[2].resolve()
  await pending[2].promise
  assert.equal(button.disabled,false)
  for (let i=0;i<2;i++) button.dispatchEvent(new Event('click'))
  assert.deepEqual(invoked,['save'])
  assert.equal(button.disabled,true)
  updates[0](new Set([path]))
  done.resolve()
  await done.promise
  await Promise.resolve()
  assert.deepEqual([...actions.keys()],['open'])
  assert.deepEqual(errors,[])
  assert.equal(updates.length,0)
})

test('conflicts keep text, revoke just the affected edit and ignore late publications',async()=>{
  const {actions,button,input,type,draft,pending,updates,errors} = await form()
  type('keep this')
  updates[0](new Set(['Other.csv']))
  assert.ok(actions.has('save'))
  await updates[0](new Set([path]))
  pending[0].resolve()
  await pending[0].promise
  assert.equal(input.value,'keep this')
  assert.match(String(errors[0]),/Books.csv changed/)
  await draft.prepare()
  assert.equal(button.disabled,true)
  assert.equal(updates.length,0)
  assert.deepEqual([...actions.keys()],['open'])
})

test('cancelling while a publication is pending leaves Save disabled and revokes its action',async()=>{
  const {actions,button,type,draft,pending,updates,invoked} = await form()
  type('new comment')
  draft.close()
  pending[0].resolve()
  await pending[0].promise
  assert.equal(button.disabled,true)
  button.dispatchEvent(new Event('click'))
  assert.equal(updates.length,0)
  assert.deepEqual(invoked,[])
  assert.deepEqual([...actions.keys()],['open'])
})
