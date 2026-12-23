import assert from 'node:assert/strict'
import test from 'node:test'
import { windowTest } from './browser.ts'
import { helpers } from './control.ts'
import { fixture } from './fixture.ts'

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const gif = 'R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
const url = 'https://example.invalid/releases/current'
const search = {type:'webSearch',id:'s',query:'PRIVATE_QUERY'}
const image = {
  type:'imageGeneration',id:'i',status:'completed',result:png,
  savedPath:'/home/codex/PRIVATE_PATH.png',revisedPrompt:'PRIVATE_PROMPT'
}
const completed = (item:object) => ({notify:'item/completed',params:{item}})

for (const surface of ['Chat','Search Space']) test(surface+' shows a web citation and saves a generated image once',async t => {
  const progress:string[] = []
  const driver = fixture([
    {notify:'item/started',params:{item:search}},completed(search),
    {notify:'item/completed',params:{turnId:'old',item:{...image,id:'old',result:gif}}},
    {notify:'item/started',params:{item:{type:image.type,id:image.id}}},completed(image),completed(image),
    {delta:'Read the '},{delta:'release notes.'},
    completed({type:'agentMessage',id:'message',text:'Read the [release notes]('+url+'). ![Remote](https://example.invalid/pixel.png)'})
  ])
  const {page,button,service,read} = await windowTest(t,{},{},{
    connect:driver.connect,
    run:turn => driver.run({...turn,progress(status,phase) {
      progress.push(status)
      turn.progress(status,phase)
    }})
  })
  const chat = surface==='Chat'
  const area = page.getByRole(chat?'complementary':'dialog',{name:surface})
  const query = 'Find the current release and generate a cover.'
  await button(surface).click()
  if (chat) {
    await button('Connect Codex').click()
    await area.getByLabel('Message Codex').fill(query)
    await button('Send').click()
  } else {
    const input = area.getByRole('combobox')
    await input.fill(query)
    await input.press('Enter')
    await button('Connect and ask').click()
  }
  const link = area.getByRole('link',{name:'release notes'})
  assert.equal(await link.getAttribute('href'),url)
  assert.equal(await link.getAttribute('rel'),'noopener noreferrer')
  const preview = area.getByRole('img',{name:'Generated image'})
  await preview.waitFor()
  assert.equal(await area.getByRole('img',{name:'Remote'}).count(),0)
  assert.equal(await preview.evaluate(async (el:HTMLImageElement) => {
    await el.decode()
    return el.naturalWidth
  }),1)
  const {agent} = helpers(service,()=>'check')
  await t.waitFor(async () => assert.equal((await agent({action:'status'})).jobs[0].status,'done'))
  const state = await agent({action:'status'})
  const rows = service.workspace.history.rows()
  assert.equal(rows.length,1)
  const [path] = rows[0].paths
  assert.match(path,/^Generated-[a-f0-9]+\.png$/)
  assert.equal(rows[0].action,'upload')
  assert.deepEqual(state.jobs[0].changes,[rows[0].id])
  const reply = chat ? read('.space/chats/'+state.chats[0].id+'.md') : state.jobs[0].partial
  assert.ok(reply.includes('![Generated image]('+path+')'))
  assert.ok(reply.includes(url))
  assert.ok(progress.includes('Searching the web') && progress.includes('Generating an image'))
  assert.doesNotMatch(JSON.stringify({reply,state,rows,progress}),/PRIVATE_|iVBOR/)
  if (!chat) await button('Close search').click()
  const card = page.getByLabel('Codex changes')
  await card.getByRole('button',{name:'Undo',exact:true}).click()
  await button('Delete').waitFor()
  assert.deepEqual(service.workspace.store.read(path),Buffer.from(png,'base64'))
  await button('Delete').click()
  await card.getByRole('button',{name:'Redo',exact:true}).waitFor()
  assert.equal(service.workspace.store.read(path),null)
})

test('invalid images, private file references and failed generations show warnings without a write',async t => {
  const failed = completed({...image,id:'failed',status:'failed',failure:{type:'usageLimitExceeded',limitId:'PRIVATE_LIMIT'}})
  const {page,button,service} = await windowTest(t,{},{},fixture([
    completed({...image,result:'bm90IGFuIGltYWdl'}),
    completed({...image,id:'truncated',result:'R0lGODlh'}),
    completed({...image,id:'other',result:undefined,fileId:'PRIVATE_FILE'}),
    failed,failed,completed({...image,id:'error',status:'failed'})
  ]))
  await button('Chat').click()
  await button('Connect Codex').click()
  await page.getByLabel('Message Codex').fill('Generate images.')
  await button('Send').click()
  await page.getByText(/could not save/i).first().waitFor()
  const {agent,chat} = helpers(service,()=>'check')
  await t.waitFor(async () => assert.equal((await agent({action:'status'})).jobs[0].status,'done'))
  const state = await agent({action:'status'})
  const {messages} = await chat(state.chats[0].id)
  assert.equal(messages.filter(m=>/could not save/i.test(m.text)).length,3)
  assert.equal(messages.filter(m=>/generation limit reached/i.test(m.text)).length,1)
  assert.equal(messages.filter(m=>/generation failed/i.test(m.text)).length,1)
  assert.doesNotMatch(JSON.stringify({messages,state}),/PRIVATE_|bm90IGFu/)
  assert.deepEqual(service.workspace.history.rows(),[])
})
