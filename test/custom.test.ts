import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { cpSync, rmSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import type { Page } from 'playwright'
import { windowTest } from './browser.ts'
import { start } from '../server/http.ts'
import type { LoadedSource } from '../shared/views.ts'
import type { ViewState } from '../shared/bridge.ts'

const shelf = 'Books/Reading List.md'
const books = '# Books\n\n- [ ] Blackbird — Zhou\n- [ ] East — Alice\n- [x] River — Book\n'
const frame = (page:Page) => page.frameLocator('iframe[title="Custom view"]')
async function choose(page:Page,name:string) {
  await page.getByRole('button',{name:'Search Space',exact:true}).click()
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

test('two live shelves, one shared upgrade, independent sort, undo and named assignment',async t => {
  const {page,tab,file,read,button,service} = await windowTest(t,{[shelf]:books})
  let id = ''
  page.on('request',req => { if (req.url().endsWith('/api')) id = req.postDataJSON().window })
  await file('Books').waitFor()
  await choose(page,'Bookshelf')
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
  assert.match(read('Want to Read.view.md'),/Unread/)
  assert.match(read('All Books.view.md'),/All/)
  const implementation = 'bookshelf'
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
  await page.getByText('Temporary',{exact:true}).waitFor()
  await blackbird.waitFor()
  assert.ok(await running!.evaluate(f => f.isConnected))
  assert.equal(read(shelf),books)
  await tab('All Books').click()
  await view.getByText('3 books').waitFor()
  assert.equal(await sort.locator('option').count(),1)
  assert.equal(await filter.inputValue(),'All')
})

test('offline copy restores saved custom code, missing, invalid and incompatible files remain recoverable',async t => {
  const {root,service,page,browser,file} = await windowTest(t,{[shelf]:books})
  await file('Books').waitFor()
  await choose(page,'Bookshelf')
  await frame(page).getByText('3 books').waitFor()
  await save(page,'List')
  await frame(page).getByText('3 books').waitFor()
  await page.close()
  await service.close()
  const copy = mkdtempSync(join(tmpdir(),'copied-space-'))
  t.after(() => rmSync(copy,{recursive:true,force:true}))
  cpSync(root,copy,{recursive:true})
  const second = await start(copy,0)
  t.after(() => second.close())
  const restored = await browser.newPage()
  restored.setDefaultTimeout(7500)
  await restored.route('**/*',r => r.request().url().startsWith(second.url+'/') ? r.continue() : r.abort())
  await restored.goto(second.url)
  await frame(restored).getByText('3 books').waitFor()
  const folder = join(copy,'.space/views/bookshelf')
  rmSync(folder,{recursive:true})
  await restored.getByRole('alert').filter({hasText:'.space/views/bookshelf/'}).waitFor()
  await restored.locator('pre').filter({hasText:'- View: bookshelf'}).waitFor()
  await restored.getByRole('button',{name:'Open '+shelf}).click()
  await restored.getByText(/Blackbird/).first().waitFor()
  await restored.getByRole('button',{name:'Back',exact:true}).click()
  const {writeFileSync} = await import('node:fs')
  cpSync(join(root,'.space/views/bookshelf'),folder,{recursive:true})
  writeFileSync(join(folder,'api.md'),'- API: 7\n')
  await restored.getByRole('alert').filter({hasText:'Unsupported'}).waitFor()
  writeFileSync(join(folder,'view.js'),'if (')
  writeFileSync(join(folder,'api.md'),'- API: 1\n')
  await restored.getByRole('alert').filter({hasText:/syntax|unexpected/i}).waitFor()
  cpSync(join(root,'.space/views/bookshelf'),folder,{recursive:true})
  await frame(restored).getByText('3 books').waitFor()
})

test('temporary HTML with no SDK components runs only as a view and is forgotten on reload',async t => {
  const {page,file,service} = await windowTest(t,{'Plain.md':'# Plain\n<script>throw Error("never")</script>'})
  await file('Plain').click()
  assert.equal(await page.locator('iframe').count(),0)
  await choose(page,'Open custom view')
  const dialog = page.getByRole('dialog',{name:'Open custom view'})
  await dialog.getByLabel('Implementation ID').fill('plain')
  await dialog.getByLabel('Provide temporary code').check()
  await dialog.getByLabel('HTML').fill('<h1>My drawing</h1>')
  await dialog.getByRole('button',{name:'Open custom view'}).click()
  await frame(page).getByRole('heading',{name:'My drawing'}).waitFor()
  await page.reload()
  await file('Plain').waitFor()
  assert.equal(await page.locator('iframe').count(),0)
  assert.equal(service.workspace.history.rows().length,0)
})
