import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { cpSync, rmSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import type { Page } from 'playwright'
import { readingFixture, projectFixture } from './view-fixtures.ts'
import { windowTest } from './browser.ts'
import { start } from '../server/http.ts'
import { serializeCustom, serializeMetadata, type LoadedSource } from '../shared/views.ts'
import type { ViewState } from '../shared/bridge.ts'
import { connectFixture } from './fixture.ts'

const shelf = 'Books/Reading List.md'
const books = '# Books\n\n- [ ] Blackbird — Zhou\n- [ ] East — Alice\n- [x] River — Book\n'
const frame = (page:Page) => page.frameLocator('iframe')
async function choose(page:Page,name:string) {
  await page.getByRole('button',{name:'Search Space',exact:true}).click()
  await page.getByRole('button',{name:'Views',exact:true}).click()
  await page.getByRole('option',{name,exact:true}).click()
}
async function save(page:Page,name:string) {
  await page.getByRole('button',{name:'Save view'}).click()
  const modal = page.getByRole('dialog',{name:'Save view'})
  await modal.getByLabel('Name').fill(name)
  await modal.getByRole('button',{name:'Save view'}).click()
  await modal.waitFor({state:'detached'})
  await page.getByRole('tab',{name,exact:true}).waitFor()
}

test('a refreshed source list preserves the focused book for keyboard input', async t => {
  const {page,put,service} = await windowTest(t,{...readingFixture().files,[shelf]:books})
  await choose(page,'Reading list')
  const view = frame(page)
  const cover = view.getByRole('button',{name:'Select East'})
  await cover.focus()
  put('Extra.md','A new source')
  service.workspace.poll()
  await view.getByLabel('Source',{exact:true}).locator('option[value="Extra.md"]').waitFor({state:'attached'})
  assert.ok(await cover.evaluate(node => document.activeElement === node))
  await page.keyboard.press('Enter')
  await view.locator('article[aria-label="East"] [aria-pressed=true]').waitFor()
  assert.equal(service.workspace.history.rows().filter(row=>row.action==='task').length,0)
})

test('two live shelves, one shared upgrade, independent sort, undo and named assignment',async t => {
  const {page,tab,file,read,button,service} = await windowTest(t,{
    ...readingFixture().files,[shelf]:books,'Incoming/Sample.txt':'Sample'
  })
  let id = ''
  page.on('request',req => { if (req.url().endsWith('/api')) id = req.postDataJSON().window })
  await file('Books').waitFor()
  await choose(page,'Reading list')
  const view = frame(page)
  const blackbird = view.getByRole('button',{name:'Select Blackbird'})
  const filter = view.getByLabel('Filter')
  const sort = view.getByLabel('Sort by')
  await blackbird.waitFor()
  await save(page,'All Books')
  await filter.selectOption('Unread')
  await view.getByText('2 books').waitFor()
  await save(page,'Want to Read')
  await blackbird.waitFor()
  await file('All Books').click({modifiers:['Control']})
  await view.getByText('3 books').waitFor()
  assert.match(read('Want to Read.view.md'),/"filter":"Unread"/)
  assert.match(read('All Books.view.md'),/"filter":"All"/)
  const implementation = 'reading'
  const {js,html,css,api,rev} = await service.execute(id,'loadSource',{implementation}) as LoadedSource
  const source = {html,css,api,js:js.replace("['Title']","['Title', 'Author']")}
  await service.execute(id,'updateSource',{implementation,base:rev,source},'layout')
  await sort.locator('option[value="Author"]').waitFor({state:'attached'})
  assert.equal(await filter.inputValue(),'All')
  await tab('Want to Read').click()
  await view.getByText('2 books').waitFor()
  assert.equal(await filter.inputValue(),'Unread')
  await sort.selectOption('Author')
  await view.locator('article[aria-label=East]:first-child').waitFor()
  await tab('All Books').click()
  await view.getByText('3 books').waitFor()
  assert.equal(await sort.inputValue(),'Title')
  await tab('Want to Read').click()
  await view.locator('article[aria-label=East]:first-child').waitFor()
  const history = () => service.workspace.history.rows()
  const update = history().find(r => r.op === 'layout')!
  assert.equal(update.variants?.length,2)
  await service.execute(id,'undo',{id:update.id},'reverse')
  await sort.locator('option[value="Author"]').waitFor({state:'detached'})
  await view.locator('article[aria-label=Blackbird]:first-child').waitFor()
  assert.equal(await sort.inputValue(),'Title')
  assert.equal(await filter.inputValue(),'Unread')
  await blackbird.click()
  await view.locator('button[aria-label="Select Blackbird"][aria-pressed=true]').waitFor()
  const inspect = async () => await service.execute(id,'inspect',{}) as {revision:number,custom:ViewState & {instance:string}}
  let state = await inspect()
  for (let n=0;!state.custom?.selection && n<30;n++) {
    await page.waitForTimeout(30)
    state = await inspect()
  }
  const {custom,revision} = state
  assert.ok(custom.selection)
  assert.equal((custom.filters as {filter:string}).filter,'Unread')
  const {name,args} = custom.actions.find(a => a.name === 'book0.read')!
  const release = service.activateAttempt('shelf','1',id)
  const invoke = () => service.execute(id,'invokeView',{revision,instance:custom.instance,name,args},'read','shelf','1')
  await invoke()
  await assert.rejects(invoke)
  release()
  await view.getByText('1 book').waitFor()
  assert.equal(history().filter(r => r.assignment === 'shelf').length,1)
  assert.match(read(shelf),/\[x\] Blackbird/)
  await service.execute(id,'undo',{id:history().find(r => r.op === 'read')!.id},'unread')
  await blackbird.waitFor()
  const running = await page.locator('iframe').elementHandle()
  await file('Want to Read').focus()
  await page.keyboard.press('Shift+F10')
  await button('Delete view').click()
  await button('Delete').click()
  await tab('Reading list').waitFor()
  const temporary = page.getByText('Temporary',{exact:true})
  assert.equal(await temporary.count(),1)
  assert.equal(await file('Incoming').getByText('Temporary',{exact:true}).count(),1)
  await blackbird.waitFor()
  assert.equal(await filter.inputValue(),'Unread')
  assert.ok(await running!.evaluate(f => f.isConnected))
  assert.equal(read(shelf),books)
  await tab('All Books').click()
  await view.getByText('3 books').waitFor()
  assert.equal(await sort.locator('option').count(),1)
  assert.equal(await filter.inputValue(),'All')
})

test('offline copy restores saved custom code, missing, invalid and incompatible files remain recoverable',async t => {
  const {root,service,page,browser,file} = await windowTest(t,{...readingFixture().files,[shelf]:books})
  await file('Books').waitFor()
  await choose(page,'Reading list')
  await frame(page).getByText('3 books').waitFor()
  await save(page,'List')
  await frame(page).getByText('3 books').waitFor()
  await page.close()
  await service.close()
  const copy = mkdtempSync(join(tmpdir(),'copied-space-'))
  cpSync(root,copy,{recursive:true})
  const second = await start(copy,0)
  t.after(async () => {await second.close(); rmSync(copy,{recursive:true,force:true})})
  const restored = await browser.newPage()
  restored.setDefaultTimeout(7500)
  await restored.route('**/*',r => r.request().url().startsWith(second.url+'/') ? r.continue() : r.abort())
  await restored.goto(second.url)
  await frame(restored).getByText('3 books').waitFor()
  const folder = join(copy,'.space/views/reading')
  rmSync(folder,{recursive:true})
  await restored.getByRole('alert').filter({hasText:'.space/views/reading/'}).waitFor()
  await restored.locator('pre').filter({hasText:'- View: reading'}).waitFor()
  await restored.getByRole('button',{name:'Open '+shelf}).click()
  await restored.getByText(/Blackbird/).first().waitFor()
  await restored.getByRole('button',{name:'Back',exact:true}).click()
  const {writeFileSync,readFileSync} = await import('node:fs')
  cpSync(join(root,'.space/views/reading'),folder,{recursive:true})
  const metadata = readFileSync(join(folder,'view.md'),'utf8')
  writeFileSync(join(folder,'view.md'),metadata.replace('- API: 1','- API: 7'))
  await restored.getByRole('alert').filter({hasText:'Unsupported'}).waitFor()
  writeFileSync(join(folder,'view.js'),'if (')
  writeFileSync(join(folder,'view.md'),metadata)
  await restored.getByRole('alert').filter({hasText:/syntax|unexpected/i}).waitFor()
  cpSync(join(root,'.space/views/reading'),folder,{recursive:true})
  await frame(restored).getByText('3 books').waitFor()
})

test('Views uses the installed name and exposes the source on an incompatible definition',async t => {
  const view = {name:'Library',implementation:'reading',settings:{source:shelf}}
  const path = '.space/views/reading/view.md'
  const {page,tab,button,put,service} = await windowTest(t,{
    [shelf]:books, [path]:serializeMetadata(view),
    '.space/views/reading/index.html':'<p>Ready</p>',
    '.space/views/reading/styles.css':'', '.space/views/reading/view.js':''
  })
  await choose(page,'Library')
  await tab('Library').waitFor()
  await frame(page).getByText('Ready').waitFor()
  await button('Close Library').click()
  put(path,serializeMetadata(view,7))
  service.workspace.poll()
  await choose(page,'reading')
  await page.getByRole('alert').filter({hasText:'Unsupported'}).waitFor()
  await page.locator('pre').filter({hasText:'- API: 7'}).waitFor()
  assert.equal(await page.locator('iframe').count(),0)
  await button('Open '+shelf).click()
  await page.getByText(/Blackbird/).first().waitFor()
})

test('plain HTML runs only as a view and the catalog has no New view button',async t => {
  const {page,file,button,service} = await windowTest(t,{'Plain.md':'# Plain\n<script>throw Error("never")</script>'})
  await file('Plain').click()
  assert.equal(await page.locator('iframe').count(),0)
  await service.execute('test','saveCustom',{
    path:'Drawing.view.md',implementation:'plain',settings:{},
    source:{api:1,html:'<h1>My drawing</h1>',css:'',js:''}
  },'drawing')
  await file('Drawing').click()
  await frame(page).getByRole('heading',{name:'My drawing'}).waitFor()
  await page.reload()
  await frame(page).getByRole('heading',{name:'My drawing'}).waitFor()
  await file('Plain').click()
  await page.locator('iframe').waitFor({state:'detached'})
  await button('Search Space').click()
  await button('Views').click()
  const drawing = page.getByRole('option',{name:'Drawing',exact:true})
  await drawing.waitFor()
  assert.equal(await button('New view').count(),0)
  await drawing.click()
  await frame(page).getByRole('heading',{name:'My drawing'}).waitFor()
  assert.deepEqual(service.workspace.history.rows().map(r => r.action),['saveCustom'])
})

test('one agent-created view outlives both files and reopens offline with its initial settings',async t => {
  const first = 'My shelf', second = 'All novels'
  const source = 'Novels.md', implementation = 'novels'
  const settings = {source,filter:'Unread',sort:'Title'}
  const {page,browser,file,button,read,service,restart} = await windowTest(t,{[source]:books},{},{
    connect:connectFixture,
    async run({call,completed}) {
      const sample = readingFixture()
      await call({action:'saveCustom',op:'shelf',requested:true,
        args:{path:first+'.view.md',implementation,source:sample.source,settings}})
      completed('Added your shelf.',{id:'answer'})
    }
  })
  await button('Chat').click()
  await button('Connect Codex').click()
  await page.getByLabel('Message Codex').fill('Create a shelf for unread novels')
  await button('Send').click()
  await page.getByText('Added your shelf.',{exact:true}).waitFor()
  await button('Hide Chat').click()
  await file(first).click()
  const view = frame(page)
  await view.getByText('2 books').waitFor()
  await view.getByLabel('Filter').selectOption('All')
  await view.getByText('3 books').waitFor()
  await save(page,second)
  assert.equal(read(first+'.view.md'),serializeCustom({name:first,implementation,settings}))
  assert.equal(read(second+'.view.md'),serializeCustom({name:second,implementation,settings:{...settings,filter:'All'}}))
  await button('Search Space').click()
  await button('Views').click()
  const entries = page.getByRole('option')
  await entries.getByText(first,{exact:true}).waitFor()
  assert.equal(await entries.count(),3)
  assert.equal(await entries.filter({hasText:'Knowledge Graph'}).count(),1)
  assert.equal(await entries.filter({hasText:second}).count(),0)
  await page.keyboard.press('Escape')
  for (const name of [first,second]) {
    await file(name).focus()
    await page.keyboard.press('Shift+F10')
    await button('Delete view').click()
    await button('Delete').click()
    await file(name).waitFor({state:'detached'})
  }
  await page.getByRole('tab',{name:first,exact:true}).waitFor()
  await view.getByText('3 books').waitFor()
  assert.equal(read(source),books)
  const changes = service.workspace.history.rows().length
  await page.close()

  const offline = async () => { throw Error('Offline') }
  const next = await restart({connect:offline,run:offline})
  const fresh = await browser.newPage()
  fresh.setDefaultTimeout(7500)
  await fresh.route('**/*',r => r.request().url().startsWith(next.url+'/') ? r.continue() : r.abort())
  await fresh.goto(next.url)
  await frame(fresh).getByText('2 books').waitFor()
  await fresh.getByRole('button',{name:'Close '+first}).click()
  await choose(fresh,first)
  await frame(fresh).getByText('2 books').waitFor()
  assert.equal(await frame(fresh).getByLabel('Source').inputValue(),source)
  assert.equal(await frame(fresh).getByLabel('Filter').inputValue(),'Unread')
  assert.equal(next.workspace.history.rows().length,changes)
  await save(fresh,'Read next')
  assert.equal(read('Read next.view.md'),serializeCustom({name:'Read next',implementation,settings}))
})

test('a pulled shelf can render and subscribe but only one deliberate edit changes Git', async t => {
  const {root,service,page,browser,file,read,restart} = await windowTest(t,{...readingFixture().files,[shelf]:books})
  await file('Books').waitFor()
  await choose(page,'Reading list')
  await frame(page).getByText('3 books').waitFor()
  await save(page,'Shelf')
  await frame(page).getByText('3 books').waitFor()
  await page.close()
  await service.close()
  const upstream = mkdtempSync(join(tmpdir(),'upstream-space-'))
  t.after(() => rmSync(upstream,{recursive:true,force:true}))
  const {execFileSync} = await import('node:child_process')
  const {writeFileSync} = await import('node:fs')
  const git = (dir:string,...args:string[]) => execFileSync('git',['-C',dir,...args],{encoding:'utf8'}).trim()
  git(upstream,'clone','-q',root,'.')
  const folder = join(upstream,'.space/views/reading')
  writeFileSync(join(folder,'index.html'),'<button>Mark as read</button><output></output>')
  writeFileSync(join(folder,'view.js'),`
    const button = document.querySelector('button')
    const statusNode = document.querySelector('output')
    let denied = 0
    const blocked = () => {statusNode.textContent = 'Rejected ' + (++denied)}
    button.onclick = event => Space.invoke(event,'read').catch(blocked)
    async function update() {
      const {ref,text} = await Space.files.read({path:Space.settings.source})
      await Space.publish({actions:[{
        name:'read',description:'Mark as read',action:'replace',
        args:{...ref,from:{text:text.replace('[ ]','[x]')}}
      }]})
      await Space.invoke(undefined,'read').catch(blocked)
      button.click()
      setTimeout(() => Space.invoke(null,'read').catch(blocked),10)
    }
    Space.subscribe(update)
    update()
  `)
  git(upstream,'-c','user.name=Fixture','-c','user.email=test@localhost','commit','-qam','Share a new layout')
  git(root,'pull','--ff-only','-q',upstream,'HEAD')
  const initial = git(root,'rev-parse','HEAD')
  const next = await restart()
  const fresh = await browser.newPage()
  fresh.setDefaultTimeout(7500)
  await fresh.goto(next.url)
  const ready = () => frame(fresh).getByText(/Rejected ([3-9]|\d{2,})$/).waitFor()
  await ready()
  await fresh.getByRole('button',{name:'Close Shelf'}).click()
  await fresh.getByRole('button',{name:'Shelf',exact:true}).click()
  await ready()
  assert.equal(git(root,'rev-parse','HEAD'),initial)
  assert.equal(read(shelf),books)
  await frame(fresh).getByRole('button',{name:'Mark as read'}).click()
  await fresh.getByRole('button',{name:'Undo'}).waitFor()
  await frame(fresh).getByText(/Rejected ([6-9]|\d{2,})$/).waitFor()
  assert.equal(read(shelf),books.replace('[ ]','[x]'))
  assert.equal(git(root,'rev-list','--count',initial+'..HEAD'),'1')
  await fresh.getByRole('button',{name:'Undo'}).click()
  await fresh.getByRole('button',{name:'Redo'}).waitFor()
  assert.equal(read(shelf),books)
})

test('a view opened without a file follows its source through a move and undo',async t => {
  const {service,page,read,file,tab} = await windowTest(t,{...readingFixture().files,[shelf]:books})
  await file('Books').waitFor()
  await choose(page,'Reading list')
  const view = frame(page)
  await view.getByText('3 books').waitFor()
  const to = 'Books/Library.md'
  await service.execute('manual','move',{path:shelf,to,rev:service.workspace.store.revision(shelf)},'rename')
  await view.locator('option[value="Books/Library.md"]:checked').waitFor({state:'attached'})
  await view.getByText('3 books').waitFor()
  await save(page,'Shelf')
  assert.match(read('Shelf.view.md'),/"source":"Books\/Library.md"/)
  assert.match(read('.space/views/reading/view.md'),/"source":"Books\/Library.md"/)
  await choose(page,'Reading list')
  await tab('Reading list').waitFor()
  await view.getByText('3 books').waitFor()
  assert.equal(await view.getByLabel('Source').inputValue(),to)
  await service.execute('manual','undo',{id:service.workspace.history.rows().find(r => r.op === 'rename')!.id},'back')
  await view.locator('option[value="Books/Reading List.md"]:checked').waitFor({state:'attached'})
  await view.getByText('3 books').waitFor()
  assert.match(read('Shelf.view.md'),/"source":"Books\/Reading List.md"/)
  assert.match(read('.space/views/reading/view.md'),/"source":"Books\/Reading List.md"/)
})

test('a restored background shelf keeps its saved filter if its file is deleted before activation',async t => {
  const {page,read,file,tab,button} = await windowTest(t,{...readingFixture().files,[shelf]:books,'Plan.md':'# Plan'})
  await choose(page,'Reading list')
  const view = frame(page)
  await view.getByLabel('Filter').selectOption('Unread')
  await view.getByText('2 books').waitFor()
  await save(page,'Unread')
  await file('Plan').click({modifiers:['Control']})
  await button('Edit Markdown').waitFor()
  await page.reload()
  await button('Edit Markdown').waitFor()
  assert.equal(await tab('Unread').getAttribute('aria-selected'),'false')
  await file('Unread').focus()
  await page.keyboard.press('Shift+F10')
  await button('Delete view').click()
  await button('Delete').click()
  await tab('Reading list').click()
  assert.equal(await view.getByLabel('Filter').inputValue(),'Unread')
  await view.getByText('2 books').waitFor()
  await save(page,'Read next')
  assert.match(read('Read next.view.md'),/"filter":"Unread"/)
})

test('a custom list retains its page and position when opening a source here or in a new tab',async t => {
  const {page,button,tab,file} = await windowTest(t,{
    ...projectFixture(),
    'Projects/Long.md':Array.from({length:110},(_,i) => '- [ ] Task '+String(i).padStart(3,'0')).join('\n')
  },{viewport:{width:1080,height:480}})
  await file('Projects').waitFor()
  await choose(page,'Project groups')
  const view = frame(page)
  await view.getByRole('button',{name:'Next tasks'}).click()
  const last = view.getByRole('button',{name:'Task 109',exact:true}).last()
  await last.scrollIntoViewIfNeeded()
  const position = () => view.locator('body').evaluate(() => scrollY)
  const offset = await position()
  assert.ok(offset > 0)
  async function check() {
    await last.waitFor()
    for (let i=0;i<30 && !await position();i++) await page.waitForTimeout(30)
    assert.ok(Math.abs((await position())-offset)<10)
  }
  await last.click({modifiers:['Control']})
  await tab('Long').waitFor()
  assert.equal(await page.getByRole('tab').count(),2)
  await tab('Project groups').click()
  await check()
  await last.click()
  await button('Back').click()
  await check()
})

test('large custom selections across tabs retain a connected active catalog',async t => {
  const large = {name:'Large',implementation:'large',settings:{}}
  const {service,page,file} = await windowTest(t,{
    'One.view.md':serializeCustom({...large,name:'One'}),
    'Two.view.md':serializeCustom({...large,name:'Two'}),
    '.space/views/large/view.md':serializeMetadata(large),
    '.space/views/large/index.html':'<p>Loading</p>',
    '.space/views/large/styles.css':'',
    '.space/views/large/view.js':"Space.publish({selection:'X'.repeat(775000)}).then(()=>document.querySelector('p').textContent='Ready')"
  })
  let id = ''
  page.on('request',req => { if (req.url().endsWith('/api')) id = req.postDataJSON().window })
  await file('One').click()
  await frame(page).getByText('Ready').waitFor()
  await file('Two').click({modifiers:['Control']})
  await page.locator('[role=tab][aria-selected=true]').filter({hasText:'Two'}).waitFor()
  await frame(page).getByText('Ready').waitFor()
  const state = await service.execute(id,'inspect',{}) as {custom:{selection:string},tabs:{view:{truncated?:boolean}}[]}
  assert.equal(state.custom.selection.length,775000)
  assert.equal(state.tabs.length,2)
  assert.ok(state.tabs.every(t => t.view.truncated))
})
