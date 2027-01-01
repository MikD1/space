import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import type { Page } from 'playwright'
import { rev } from '../server/store.ts'
import { fixture } from './fixture.ts'
import { releaseTest } from './release.ts'

type App = Awaited<ReturnType<typeof releaseTest>>

function controls(page:Page) {
  const button = (name:string) => page.getByRole('button',{name,exact:true})
  const file = (name:string) => page.getByRole('complementary',{name:'Files'}).getByRole('button',{name,exact:true})
  const chat = page.getByRole('complementary',{name:'Chat'})
  const card = chat.getByRole('region',{name:'Codex changes'})
  const note = page.getByRole('article',{name:'Reading mode'})
  async function send(text:string) {
    await button('Connect Codex').click()
    await chat.getByLabel('Message Codex').fill(text)
    await button('Send').click()
  }
  return {button,file,chat,card,note,send}
}

async function timetable(app:App) {
  const printer = await app.page.context().browser()!.newPage()
  await printer.setContent('<p style="break-after:page">Kyoto Express at 09:40</p><p>Platform 17</p>')
  const pdf = await printer.pdf()
  await printer.close()
  app.put('Rail.pdf',pdf)
  await controls(app.page).file('Rail.pdf').waitFor()
  return pdf
}

function checkOriginal(app:App,pdf:Buffer) {
  assert.deepEqual(readFileSync(join(app.root,'Rail.pdf')),pdf)
  assert.deepEqual(app.service.workspace.store.git(['show','HEAD:Rail.pdf']),pdf)
}

async function checkPage(page:Page, number:number, text:string) {
  const layer = page.locator(`.pdfViewer .page[data-page-number="${number}"] .textLayer`)
  await layer.getByText(text).first().waitFor()
  assert.equal(await page.getByLabel('Page number',{exact:true}).inputValue(),String(number))
  assert.ok(await layer.evaluate(el => {
    const rect = el.getBoundingClientRect()
    return rect.top < innerHeight && rect.bottom > 0
  }))
}

test('release 1: review old notes and an export, stop, retry and remove only the reviewed inputs',async t => {
  const old = {'Old/Train.md':'# Train\n\nKyoto in October.\n','Old/Walk.md':'# Walk\n\nVisit the river.\n'}
  const archive = JSON.stringify([{title:'Autumn plans',mapping:{suggestion:{message:{
    author:{role:'assistant'},content:{content_type:'text',parts:['Go at sunrise. Bring binoculars.']}
  }}}}])
  const trip = '# Trip\n\nOctober · Kyoto Express at 09:40. [Rail.pdf, p. 1](../Rail.pdf#page=1)\n\nSee [[Travel/Kyoto]].\n'
  const city = '# Kyoto\n\nVisit the river at sunrise.\n\nSee [[Travel/Trip]].\n'
  const first = {action:'create',op:'trip',requested:true,args:{path:'Travel/Trip.md',from:{text:trip}},expect:'Travel/Trip.md'}
  const source = {path:'Old/Train.md',rev:rev(Buffer.from(old['Old/Train.md']))}
  const prompts:string[] = []
  const app = await releaseTest(t,{...old,'conversations.json':archive},fixture(turn => {
    prompts.push(turn.prompt)
    if (prompts.length === 1) return [
      {action:'files',args:{inventory:true,folder:'Old'},expect:'Old/Walk.md'},
      {action:'read',args:{path:source.path},expect:'Kyoto in October'},
      {action:'read',args:{path:'Old/Walk.md'},expect:'Visit the river'},
      {script:'cat conversations.json',expect:'Go at sunrise'},
      {action:'document',args:{path:'Rail.pdf',rev:rev(pdf),page:1},expect:'Kyoto Express at 09:40'},
      {action:'ask',args:{question:'Trip for the October train and Kyoto for the sunrise walk. Link them?'},expect:'Use Travel'},
      {action:'mkdir',op:'folder',requested:true,args:{path:'Travel'},expect:'Travel'},
      first,
      {action:'processed',args:source,expect:source.rev},
      {delta:'The itinerary is ready.'},{wait:60000}
    ]
    return [
      {action:'files',args:{inventory:true,folder:'Old'},expect:'"processed":true'},
      {action:'read',args:{path:'Travel/Trip.md'},expect:'[[Travel/Kyoto]]'},
      // Replaying the same operation must return the original receipt.
      first,
      {action:'create',op:'city',requested:true,args:{path:'Travel/Kyoto.md',from:{text:city}},expect:'Travel/Kyoto.md'},
      {delta:'Review [[Travel/Trip]] and [[Travel/Kyoto]].'}
    ]
  }))
  const pdf = await timetable(app)
  const git = (...args:string[]) => app.service.workspace.store.git(args).toString()
  function checkInputs() {
    for (const [path,text] of Object.entries(old)) assert.equal(app.read(path),text)
    assert.equal(app.read('conversations.json'),archive)
    checkOriginal(app,pdf)
  }
  const initial = controls(app.page)
  assert.equal(prompts.length,0)
  await initial.button('Chat').click()
  await initial.send('Organize Old, conversations.json and Rail.pdf. Show me examples first.')
  await initial.chat.getByText('Trip for the October train and Kyoto for the sunrise walk. Link them?').waitFor()
  assert.equal(existsSync(join(app.root,'Travel')),false)
  checkInputs()
  await initial.chat.getByLabel('Your answer').fill('Use Travel and link both ways. Keep the sources.')
  await initial.button('Answer').click()
  await initial.chat.getByText('The itinerary is ready.').waitFor()
  await initial.button('Stop Codex').click()
  await initial.button('Retry').waitFor()
  await initial.card.getByText('2 changes').waitFor()
  await initial.button('View changes').click()
  await initial.card.getByRole('button',{name:/Travel\/Trip.md/}).waitFor()
  assert.deepEqual(readdirSync(join(app.root,'Travel')),['Trip.md'])
  assert.equal(app.read('Travel/Trip.md'),trip)
  checkInputs()

  const page = await app.restart()
  const {button,chat,card,note,file} = controls(page)
  await button('Open in Chat').click()
  await chat.getByRole('status').filter({hasText:/^stopped$/i}).waitFor()
  await button('Connect Codex').click()
  await button('Retry').click()
  await chat.getByRole('article').getByRole('link',{name:'Kyoto'}).waitFor()
  await card.getByText('3 changes').waitFor()
  assert.equal(prompts.length,2)
  const resumed = JSON.parse(prompts[1])
  assert.match(prompts[1],/Use Travel and link both ways/)
  assert.deepEqual(resumed.processed,[source])
  assert.equal(resumed.completed.length,2)
  assert.equal(resumed.completed[0].op,'folder')
  assert.equal(resumed.completed[1].op,'trip')
  const changes = app.service.workspace.history.rows().filter(row => row.assignment === resumed.assignment)
  assert.deepEqual(changes.map(row => row.paths),[['Travel/Kyoto.md'],['Travel/Trip.md'],['Travel']])
  assert.equal(changes[1].id,resumed.completed[1].id)
  assert.equal(changes[2].id,resumed.completed[0].id)
  assert.notEqual(changes[0].attempt,changes[1].attempt)
  checkInputs()
  await button('View changes').click()
  await card.getByRole('button',{name:/Travel\/Trip.md/}).click()
  await card.getByRole('button',{name:'Open note'}).click()
  await note.getByRole('link',{name:'Rail.pdf, p. 1'}).click()
  await checkPage(page,1,'Kyoto Express at 09:40')
  await button('Back').click()
  await note.getByRole('link',{name:'Kyoto'}).click()
  await note.getByText('Visit the river at sunrise.').waitFor()
  await note.getByRole('link',{name:'Trip'}).click()
  await note.getByRole('heading',{name:'Trip'}).waitFor()

  const dialog = page.getByRole('dialog',{name:'Confirm deletion'})
  await file('Old').hover()
  await button('Actions for Old').click()
  await button('Delete folder').click()
  await dialog.getByText('Delete Old?').waitFor()
  await dialog.getByText(/2 notes/).click()
  for (const path of Object.keys(old)) await dialog.getByText(path,{exact:true}).waitFor()
  await dialog.getByText('No incoming references found.').waitFor()
  checkInputs()
  await dialog.getByRole('button',{name:'Delete'}).click()
  await file('Old').waitFor({state:'detached'})
  assert.equal(existsSync(join(app.root,'Old')),false)
  for (const [path,text] of Object.entries(old)) assert.equal(git('show','HEAD^:'+path),text)
  assert.equal(app.read('Travel/Trip.md'),trip)
  assert.equal(app.read('Travel/Kyoto.md'),city)

  const later = 'Booking reference 9247\n'
  app.put('Travel/Booking.md',later)
  assert.equal(await file('Travel').getAttribute('aria-expanded'),'true')
  await file('Booking').waitFor()
  // A fresh file listing can arrive before the service polls external edits.
  await t.waitFor(() => assert.equal(git('show','HEAD:Travel/Booking.md'),later),{timeout:7500})
  await card.getByRole('button',{name:'Undo all'}).click()
  for (const name of ['Kyoto','Trip']) {
    await dialog.getByText('Delete Travel/'+name+'.md?').waitFor()
    await dialog.getByRole('button',{name:'Delete'}).click()
  }
  await card.getByRole('button',{name:/Travel.*Kept/}).waitFor()
  assert.deepEqual(readdirSync(join(app.root,'Travel')),['Booking.md'])
  assert.equal(app.read('Travel/Booking.md'),later)
  await button('Redo 2').click()
  await file('Kyoto').waitFor()
  const reopened = controls(await app.restart())
  await reopened.file('Travel').click()
  await reopened.file('Trip').click()
  await reopened.note.getByRole('link',{name:'Kyoto'}).click()
  await reopened.note.getByRole('heading',{name:'Kyoto'}).waitFor()
  assert.equal(existsSync(join(app.root,'Old')),false)
  assert.equal(git('ls-files','--','Old'),'')
  const retained = {'Travel/Booking.md':later,'Travel/Trip.md':trip,'Travel/Kyoto.md':city,'conversations.json':archive}
  for (const [path,text] of Object.entries(retained)) {
    assert.equal(app.read(path),text)
    assert.equal(git('show','HEAD:'+path),text)
  }
  assert.doesNotMatch(app.read('.space/chats/'+resumed.conversation+'.md'),/binoculars|too late/)
  checkOriginal(app,pdf)
})

test('release 2: consult the same PDF after restart, cite an omitted detail and undo the extraction',async t => {
  const original = '# Ticket\n\nPaid in full.\n'
  const extracted = original+'\nKyoto Express at 09:40. [Rail.pdf, p. 1](Rail.pdf#page=1)\n'
  const prompts:string[] = []
  const app = await releaseTest(t,{'Ticket.md':original},fixture(turn => {
    prompts.push(turn.prompt)
    const doc = {path:'Rail.pdf',rev:rev(pdf)}
    return prompts.length === 1 ? [
      {action:'document',args:{...doc,page:1},expect:'Kyoto Express at 09:40'},
      {action:'replace',op:'ticket',requested:true,
        args:{path:'Ticket.md',rev:rev(Buffer.from(original)),from:{text:extracted}},expect:'Ticket.md'},
      {delta:'Added the departure to [[Ticket]] from [Rail.pdf, p. 1](Rail.pdf#page=1).'}
    ] : [
      {action:'read',args:{path:'Ticket.md'},expect:'09:40'},
      {action:'document',args:{...doc,page:2},expect:'Platform 17'},
      {delta:'Platform 17, according to [Rail.pdf, p. 2](Rail.pdf#page=2).'}
    ]
  }))
  const pdf = await timetable(app)
  const initial = controls(app.page)
  await initial.file('Ticket').click()
  await initial.button('Chat').click()
  await initial.send('Record just the train and departure from Rail.pdf in Ticket.')
  await initial.chat.getByRole('article').getByRole('link',{name:'Rail.pdf, p. 1'}).waitFor()
  await initial.note.getByText(/Kyoto Express at 09:40/).waitFor()
  assert.equal(app.read('Ticket.md'),extracted)
  checkOriginal(app,pdf)

  const restarted = await app.restart()
  const {file,button,send,chat,card,note} = controls(restarted)
  await file('Rail.pdf').click()
  await checkPage(restarted,1,'Kyoto Express at 09:40')
  await button('Back').click()
  await note.getByText(/Kyoto Express at 09:40/).waitFor()
  await button('Open in Chat').click()
  await chat.getByText('Rail.pdf, p. 1',{exact:true}).waitFor()
  await send('Which platform does the original specify?')
  const answer = chat.getByRole('article').filter({hasText:'Platform 17'})
  await answer.getByText('Rail.pdf, p. 2',{exact:true}).waitFor()
  await answer.getByRole('link',{name:'Rail.pdf, p. 2'}).click()
  await checkPage(restarted,2,'Platform 17')
  await button('Back').click()
  await note.getByText(/Kyoto Express at 09:40/).waitFor()
  assert.equal(prompts.length,2)
  assert.match(prompts[1],/Added the departure/)
  assert.doesNotMatch(prompts[1],/Platform 17/)
  assert.equal(app.read('Ticket.md'),extracted)
  await card.getByRole('button',{name:'Undo'}).click()
  await card.getByRole('button',{name:'Redo'}).waitFor()
  await note.getByText(/Kyoto Express/).waitFor({state:'detached'})
  assert.equal(app.read('Ticket.md'),original)
  checkOriginal(app,pdf)

  const again = await app.restart()
  const reopened = controls(again)
  await reopened.button('Open in Chat').click()
  await reopened.card.getByRole('button',{name:'Redo'}).waitFor()
  await reopened.chat.getByRole('link',{name:'Rail.pdf, p. 2'}).click()
  await checkPage(again,2,'Platform 17')
  await reopened.file('Ticket').click()
  await reopened.note.getByText('Paid in full.').waitFor()
  assert.equal(app.read('Ticket.md'),original)
  assert.equal(app.service.workspace.store.git(['show','HEAD:Ticket.md']).toString(),original)
  checkOriginal(app,pdf)
})
