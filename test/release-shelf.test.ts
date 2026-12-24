import assert from 'node:assert/strict'
import test from 'node:test'
import { example } from '../server/views.ts'
import type { Context } from '../shared/agent.ts'
import type { ViewState } from '../shared/bridge.ts'
import { readTranscript } from '../shared/search.ts'
import { serializeCustom, serializeMetadata, type LoadedSource } from '../shared/views.ts'
import { releaseTest } from './release.ts'

const source = 'Books/Reading List.md'
const books = `# Reading List

- [x] Candide — Voltaire
- [ ] Solaris — Lem
- [ ] Dune — Herbert
- [ ] Emma — Austen
- [ ] Germinal — Zola
`
const implementation = 'bookshelf'
const root = '.space/views/bookshelf/'
const bookshelf = example(implementation)
const original = bookshelf.source!
const variant = (name:string,filter:string) =>
  serializeCustom({name,implementation,settings:{source,filter,sort:'Title'}})

// Use only the bridge for the second rendering. Every render also attempts
// one passive mutation so a refresh after a legitimate edit cannot hide one.
const plain = {
  api:1,html:'<output></output><ol></ol>',css:'',
  js:`
    let version = 0
    // Opening the source replaces the frame and cancels outstanding requests.
    function report(error) {
      if (error.message !== 'The view was closed.') throw error
      document.querySelector('output').textContent = error.message
    }
    async function render() {
      const current = ++version
      const {source,filter} = Space.settings
      const {items} = await Space.query('tasks',{note:source,timezone:'UTC',
        filters:{folder:'',date:'Any date',status:filter==='Unread'?'Open':'All tasks',group:'Note'}})
      if (current!==version) return
      const actions = [], rows = []
      for (const [index,item] of items.sort((a,b)=>a.text.localeCompare(b.text)).entries()) {
        const {path,rev,box,from,to,done} = item
        const title = item.text.split(' — ')[0]
        const id = 'book'+index
        const row = document.createElement('li')
        row.append(title)
        function bind(label,binding) {
          actions.push(binding)
          const button = document.createElement('button')
          button.textContent = label
          button.onclick = event => Space.invoke(event,binding.name).catch(report)
          row.append(button)
        }
        const label = done?'Mark as unread':'Mark as read'
        bind(label,{name:id+(done?'.unread':'.read'),description:label+' · '+title,
          action:'task',args:{path,base:rev,box,edit:{done:!done}}})
        bind('Open source',{name:id+'.open',description:'Open source',action:'open',args:{path,selection:[from,to]}})
        rows.push(row)
      }
      const selection = items.some(item=>item.box===Space.selection?.box)?Space.selection:null
      await Space.publish({actions,selection,filters:{...Space.settings,page:0}})
      const blocked = await Space.invoke(null,actions[0].name).then(()=>false,()=>true)
      if (current!==version) return
      document.querySelector('ol').replaceChildren(...rows)
      document.querySelector('output').textContent = rows.length+' books · '+(blocked?'Blocked':'Allowed')
    }
    const refresh = () => render().catch(report)
    Space.subscribe(refresh)
    refresh()
  `
}

type Shelf = ViewState & {instance:string,selection:{title:string,box:number}|null}
type Request = {assignment:string,conversation:string,context:Context,messages:{text:string}[]}
const open = 'Open All Books'
const sort = 'Add author sorting to both shelves'
const choose = 'Choose three unread books including my selection'
const redraw = 'Replace the covers with a plain list'
const mark = 'Mark the selected book as read'

test('release · Codex chooses three live unread books and marks one through the same actions after a layout change',async t=>{
  const turns = new Map<string,Request & {custom:Shelf}>()
  const all = variant('All Books','All'), unread = variant('Want to Read','Unread')
  const {page,service,read} = await releaseTest(t,{
    [source]:books,'All Books.view.md':all,'Want to Read.view.md':unread,
    [root+'api.md']:serializeMetadata(bookshelf),[root+'view.js']:original.js,
    [root+'index.html']:original.html,[root+'styles.css']:original.css
  },{
    async connect() {},
    async run({prompt,call,delta}) {
      const request:Request = JSON.parse(prompt.split('\n').at(-1)!)
      const text = request.messages.at(-1)!.text
      const {revision,custom} = await call({action:'inspect',args:{}}) as {revision:number,custom:Shelf}
      turns.set(text,{...request,custom})
      if (text===open) {
        await call({action:'command',args:{action:'open',revision,args:{path:'All Books.view.md'}}})
        delta('Opened All Books.')
      } else if (text===sort || text===redraw) {
        const {api,html,css,js,rev} = await call({action:'loadSource',args:{implementation}}) as LoadedSource
        const source = text===sort?{api,html,css,js:js.replace("['Title']","['Title', 'Author']")}:plain
        await call({action:'updateSource',op:'layout',requested:true,args:{implementation,base:rev,source}})
        delta(text===sort?'Added author sorting.':'Replaced the covers.')
      } else if (text===choose) {
        const selected = custom.selection!.title
        const titles = custom.actions.filter(action=>action.name.endsWith('.read'))
          .map(action=>action.description.split(' · ')[1])
        delta([selected,...titles.filter(title=>title!==selected).slice(0,2)].join(', '))
      } else {
        assert.equal(text,mark)
        const {name,args} = custom.actions.find(action=>action.action==='task' && action.args.box===custom.selection!.box)!
        await call({action:'invokeView',op:'read',requested:true,args:{revision,instance:custom.instance,name,args}})
        delta('Marked '+custom.selection!.title+' as read.')
      }
    }
  })
  const shelf = page.frameLocator('iframe[title="Custom view"]')
  const chat = page.getByRole('complementary',{name:'Chat'})
  const button = (name:string) => page.getByRole('button',{name,exact:true})
  const tab = (name:string) => page.getByRole('tab',{name,exact:true})
  const card = chat.getByRole('region',{name:'Codex changes'})
  const filter = shelf.getByLabel('Filter')
  const order = shelf.getByLabel('Sort by')
  const history = () => service.workspace.history.rows()
  async function send(text:string,answer:string) {
    await chat.getByLabel('Message Codex').fill(text)
    await button('Send').click()
    await chat.getByRole('article').getByText(answer,{exact:true}).waitFor()
    return turns.get(text)!
  }
  async function resume(title:string) {
    await button('Chat history').click()
    await chat.getByRole('button',{name:title,exact:true}).click()
  }
  await button('Chat').click()
  await button('Connect Codex').click()
  const first = await send(open,'Opened All Books.')
  await shelf.getByText('5 books',{exact:true}).waitFor()
  assert.equal(await filter.inputValue(),'All')
  assert.equal(read(source),books)
  assert.deepEqual(history(),[])

  await button('New chat').click()
  await button('Want to Read').click({modifiers:['Control']})
  await shelf.getByText('4 books',{exact:true}).waitFor()
  await send(sort,'Added author sorting.')
  const author = order.locator('option[value="Author"]')
  await author.waitFor({state:'attached'})
  await order.selectOption('Author')
  await shelf.locator('article[aria-label=Emma]:first-child').waitFor()
  await tab('All Books').click()
  await shelf.getByText('5 books',{exact:true}).waitFor()
  await author.waitFor({state:'attached'})
  assert.equal(await order.inputValue(),'Title')
  assert.equal(await filter.inputValue(),'All')
  await tab('Want to Read').click()
  await shelf.locator('article[aria-label=Emma]:first-child').waitFor()
  assert.equal(await filter.inputValue(),'Unread')
  assert.deepEqual(history()[0].variants,['All Books.view.md','Want to Read.view.md'])
  await card.getByRole('button',{name:'Undo',exact:true}).click()
  await shelf.locator('article[aria-label=Dune]:first-child').waitFor()
  assert.equal(await order.inputValue(),'Title')
  assert.equal(await filter.inputValue(),'Unread')
  await tab('All Books').click()
  await shelf.getByText('5 books',{exact:true}).waitFor()
  assert.equal(await author.count(),0)
  assert.equal(await filter.inputValue(),'All')

  await resume(open)
  await filter.selectOption('Unread')
  await shelf.getByText('4 books',{exact:true}).waitFor()
  await shelf.getByRole('button',{name:'Select Solaris'}).click()
  await shelf.getByRole('button',{name:'Select Solaris',pressed:true}).waitFor()
  const picked = await send(choose,'Solaris, Dune, Emma')
  assert.equal(picked.conversation,first.conversation)
  assert.equal(picked.context.path,'All Books.view.md')
  assert.deepEqual(picked.context.filters,{source,filter:'Unread',sort:'Title',page:0})
  assert.deepEqual(picked.context.filters,picked.custom.filters)
  assert.deepEqual(picked.context.selection,picked.custom.selection)
  assert.equal(picked.custom.selection!.title,'Solaris')
  assert.equal(read('All Books.view.md'),all)
  assert.equal(await card.count(),0)
  await resume(sort)
  await send(redraw,'Replaced the covers.')
  await shelf.getByText('4 books · Blocked').waitFor()
  assert.equal(read(source),books)
  assert.equal(history().length,2)
  await resume(open)
  const marked = await send(mark,'Marked Solaris as read.')
  assert.equal(marked.conversation,first.conversation)
  assert.notEqual(marked.custom.instance,picked.custom.instance)
  const bindings = (view:Shelf) => view.actions.map(({name,action,args})=>({name,action,args}))
  assert.deepEqual(bindings(marked.custom),bindings(picked.custom))
  await shelf.getByText('3 books · Blocked').waitFor()
  const solaris = shelf.getByRole('listitem').filter({hasText:'Solaris'})
  assert.equal(await solaris.count(),0)
  assert.equal(read(source),books.replace('[ ] Solaris','[x] Solaris'))
  const changes = history().filter(row=>row.paths.includes(source))
  assert.deepEqual(changes.map(row=>row.assignment),[marked.assignment])
  assert.deepEqual(changes[0].paths,[source])
  const transcript = readTranscript(read('.space/chats/'+first.conversation+'.md'))
  assert.deepEqual(transcript.messages.filter(m=>m.role==='user').map(m=>m.text),[open,choose,mark])
  await card.getByRole('button',{name:/Reading List.md/}).click()
  await card.getByText(/\[x\] Solaris/).waitFor()
  assert.equal(await card.count(),1)
  await card.getByRole('button',{name:'Undo',exact:true}).click()
  await card.getByRole('button',{name:'Redo',exact:true}).waitFor()
  await shelf.getByText('4 books · Blocked').waitFor()
  await solaris.getByRole('button',{name:'Open source'}).click()
  await page.waitForFunction(()=>window.getSelection()?.toString().includes('Solaris'))
  assert.equal(read(source),books)
  assert.equal(read('Want to Read.view.md'),unread)
  assert.equal(history().length,3)
  assert.equal(history().find(row=>row.assignment===marked.assignment)?.state,'Undone')
})
