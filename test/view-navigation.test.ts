import test from 'node:test'
import assert from 'node:assert/strict'
import { windowTest } from './browser.ts'
import type { ViewContext } from '../shared/bridge.ts'

test('keyboard navigation in a view keeps saved and temporary settings separate', async t => {
  const {page,button,tab,file,read,service} = await windowTest(t,{
    'Project.md':'- [ ] Order samples\n- [x] Watch for status\n'
  })
  const frame = page.frameLocator('iframe')
  const combo = (name:string) => frame.getByRole('combobox',{name,exact:true})
  const inView = (name:string) => frame.getByRole('button',{name,exact:true})
  const context = () => frame.locator('body').evaluate(() => {
    const {name,viewName,builtIn,saved,opened} = (window as typeof window & {Space:ViewContext}).Space
    return {name,viewName,builtIn,saved,opened}
  })
  await file('Project').click()
  await page.keyboard.press('Control+k')
  await button('Views').click()
  const tasks = page.getByRole('option',{name:'Tasks',exact:true})
  await tasks.locator('.lucide-square-check-big').waitFor()
  await tasks.click()
  await frame.getByText('No tasks match these filters.').waitFor()
  assert.deepEqual(await context(),{name:'Tasks',viewName:'Tasks',builtIn:true,saved:false,opened:null})
  await combo('Due date').selectOption('Any date')
  await inView('Order samples').waitFor()
  await combo('Status').focus()
  await page.keyboard.press('Control+k')
  const search = page.getByRole('dialog',{name:'Search Space'})
  await search.waitFor()
  await page.keyboard.press('Escape')
  await search.waitFor({state:'detached'})

  await button('Save view').click()
  const form = page.getByRole('dialog',{name:'Save view'})
  await form.getByLabel('Name').fill('Open work')
  await form.getByRole('button',{name:'Save view',exact:true}).click()
  await tab('Open work').locator('.lucide-square-check-big').waitFor()
  await inView('Restore saved filters').waitFor()
  assert.deepEqual(await context(),{name:'Open work',viewName:'Tasks',builtIn:true,saved:true,opened:null})
  const settings = read('Open work.view.md')
  await combo('Status').selectOption('Completed')
  await inView('Watch for status').waitFor()
  await inView('Restore saved filters').click()
  await inView('Order samples').click()
  await tab('Project').waitFor()
  await button('Back').click()
  await inView('Order samples').waitFor()
  assert.equal((await context()).opened?.path,'Project.md')

  await combo('Status').focus()
  await page.keyboard.press('Alt+ArrowLeft')
  await tab('Tasks').waitFor()
  assert.equal(await combo('Due date').inputValue(),'Any date')
  await combo('Status').focus()
  await page.keyboard.press('Alt+ArrowRight')
  await tab('Open work').waitFor()
  await inView('Return to built-in Tasks').click()
  await tab('Tasks').waitFor()
  assert.equal(await combo('Due date').inputValue(),'Today')
  assert.equal(read('Open work.view.md'),settings)

  await button('Back').click()
  await inView('Restore saved filters').waitFor()
  const original = await page.locator('iframe').elementHandle()
  await file('Open work').focus()
  await page.keyboard.press('Shift+F10')
  await button('Delete view').click()
  await button('Delete').click()
  await tab('Tasks').waitFor()
  await inView('Restore saved filters').waitFor({state:'detached'})
  assert.ok(await original!.evaluate(el => el.isConnected))
  assert.equal((await context()).saved,false)
  assert.equal(await combo('Due date').inputValue(),'Any date')
  assert.deepEqual(service.workspace.history.rows().map(r=>r.action),['delete','saveView'])
})

test('renaming a variant keeps the catalog name, while a metadata edit updates icons and defaults', async t => {
  const definition = '.space/views/board/view.md'
  const {page,button,tab,file,read,put,service} = await windowTest(t,{
    [definition]:'# Board\n- API: 1\n- Icon: star\n- Settings: {"filter":"All"}\n',
    '.space/views/board/index.html':'<h1></h1>',
    '.space/views/board/styles.css':'',
    '.space/views/board/view.js':`
      function render() {
        document.querySelector('h1').textContent = [Space.name, Space.viewName, Space.settings.filter].join(' · ')
      }
      Space.subscribe(render)
      render()`,
    'Daily.view.md':'- View: board\n- Settings: {"filter":"Open"}\n'
  })
  const heading = (name:string) => page.frameLocator('iframe').getByRole('heading',{name,exact:true}).waitFor()
  await file('Daily').click()
  await heading('Daily · Board · Open')
  const path = 'Daily.view.md'
  await service.execute('manual','move',{path,to:'Morning.view.md',base:service.workspace.store.revision(path)},'rename')
  await tab('Morning').locator('.lucide-star').waitFor()
  await heading('Morning · Board · Open')
  assert.equal(await page.locator('iframe').getAttribute('title'),'Morning')
  put(definition,read(definition).replace('Board','Studio').replace('star','network').replace('All','Done'))
  service.workspace.poll()
  await tab('Morning').locator('.lucide-network').waitFor()
  await heading('Morning · Studio · Open')
  await button('Search Space').click()
  await button('Views').click()
  const studio = page.getByRole('option',{name:'Studio',exact:true})
  await studio.locator('.lucide-network').waitFor()
  await studio.click()
  await heading('Studio · Studio · Done')
})
