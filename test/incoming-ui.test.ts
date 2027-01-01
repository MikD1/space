import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { viewUpdates } from '../client/view-updates.ts'
import { windowTest } from './browser.ts'
import { connectFixture } from './fixture.ts'

test('Files shows Incoming from the first temporary file until the last one leaves', async t => {
  const {root,page,file,button,put,service} = await windowTest(t,{})
  const folder = file('Incoming')
  const empty = page.getByText('No files yet')
  const expand = button('Expand all folders')
  await empty.waitFor()
  assert.equal(await folder.count(),0)
  assert.ok(await expand.isDisabled())
  assert.deepEqual(readdirSync(join(root,'Incoming')),[])

  const nested = 'Incoming/Event/Scans/Page.txt'
  put(nested,'Page')
  service.workspace.poll()
  await folder.getByText('Temporary').waitFor()
  assert.ok(await empty.isHidden())
  await expand.click()
  await file('Page.txt').waitFor()
  await file('Page.txt').press('Shift+F10')
  const menu = page.getByRole('group',{name:nested+' actions'})
  await menu.waitFor()
  unlinkSync(join(root,nested))
  service.workspace.poll()
  await empty.waitFor()
  assert.ok(await menu.isHidden())
  assert.equal(await folder.count(),0)
  assert.ok(await expand.isDisabled())
  assert.deepEqual(readdirSync(join(root,'Incoming/Event/Scans')),[])

  put('Incoming/Direct.txt','')
  service.workspace.poll()
  await folder.waitFor()
  assert.equal(await folder.getAttribute('aria-expanded'),'false')
  await folder.click()
  await file('Direct.txt').waitFor()
  unlinkSync(join(root,'Incoming/Direct.txt'))
  put('Events/Incoming/Keep.md','Keep')
  service.workspace.poll()
  await file('Events').click()
  await page.locator('.tree-item[title="Events/Incoming"]').click()
  await file('Keep').waitFor()
  assert.equal(await page.locator('.tree-item[title="Incoming"]').count(),0)
})

test('Files keeps a conflicting root file named Incoming and its warning visible', async t => {
  const {page,file} = await windowTest(t,{Incoming:'Existing file'})
  await page.getByRole('alert').filter({hasText:/Incoming must be a real directory/}).waitFor()
  await file('Incoming').waitFor()
})

test('Files opens temporary copies as local previews without editor actions or automatic prompt context', async t => {
  const turns:string[] = []
  const {page,button,file,put,read,service} = await windowTest(t,{'Incoming/First.txt':'First'}, {}, {
    connect:connectFixture,
    async run({prompt,completed}) {
      turns.push(prompt)
      completed('Fixture answer',{id:'answer',phase:'final_answer'})
    }
  })
  const folder = file('Incoming')
  await folder.getByText('Temporary').waitFor()
  await folder.click()
  assert.equal(await button('Actions for Incoming').count(),0)
  assert.equal(await button('New note in Incoming').count(),0)
  const path = 'Incoming/Event/Private.md'
  put(path,'- [ ] Temporary task')
  put('Incoming/Event/Raw.CSV','Type,Name\n1,Unedited')
  put('Incoming/Event/Test.view.md','- View: tasks\n- Settings: {}')
  service.workspace.poll()
  await file('Event').click()
  assert.ok(await button('Open note').isDisabled())
  const note = file('Private.md')
  await note.press('F2')
  assert.equal(await page.getByLabel('Rename',{exact:true}).count(),0)
  assert.equal(await note.evaluate(el => el.parentElement!.draggable),false)
  await note.press('Shift+F10')
  const actions = page.locator('.file-menu button')
  await actions.first().waitFor()
  assert.deepEqual(await actions.allTextContents(),['Open in new tab'])
  await actions.first().click()
  const text = page.getByRole('textbox',{name:'Plain text'})
  await text.getByText('Temporary task',{exact:false}).waitFor()
  assert.equal(await text.getAttribute('aria-readonly'),'true')
  assert.equal(await button('Edit Markdown').count(),0)
  await page.getByRole('navigation').getByText(/Temporary.*Read-only/).waitFor()
  put(path,'Replaced input')
  service.workspace.poll()
  await text.getByText('Replaced input').waitFor()
  await file('Raw.CSV').click()
  await text.getByText('1,Unedited').waitFor()
  assert.equal(await button('Edit CSV text').count(),0)
  await file('Test.view.md').click()
  await text.getByText('- View: tasks').waitFor()
  assert.equal(await page.locator('iframe').count(),0)
  await note.click()
  await text.getByText('Replaced input').waitFor()
  await page.reload()
  await text.getByText('Replaced input').waitFor()
  assert.equal(service.workspace.history.rows().length,0)
  assert.equal(read(path),'Replaced input')
  assert.deepEqual(turns,[])
  await text.press('Control+a')
  await button('Chat').click()
  await page.locator('.disclosure').getByText(/permanently delete processed files/).waitFor()
  await button('Connect Codex').click()
  const composer = page.getByLabel('Message Codex')
  await composer.fill('@Private')
  assert.equal(await button('Pin current note').count(),0)
  assert.equal(await page.getByRole('listbox',{name:'Mention a note'}).count(),0)
  await composer.fill('Check context')
  await button('Send').click()
  await page.getByText('Fixture answer').waitFor()
  assert.equal(turns.length,1)
  assert.doesNotMatch(turns[0],/Private\.md|Replaced input/)
})

test('temporary notes, tasks, CSV and views never enter ordinary sources, including after index updates', async t => {
  const name = 'Events/Incoming/Keep.md'
  const {page,button,file,service,put} = await windowTest(t,{
    'Incoming/Ignore.md':'- [ ] Skip witness',
    'Incoming/Raw.csv':'A\nSkip witness',
    'Incoming/Ignore.view.md':'- View: tasks\n- Settings: {}',
    'Incoming/Broken.md':Buffer.from([0]),
    'Incoming/Photos/Dot.gif':Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64'),
    [name]:'- [ ] Keep witness\n\n[[Incoming/Ignore]]',
    'Events/Incoming/Keep.csv':'A\nKeep witness'
  })
  const {workspace,index} = service
  const run = (action:string,args:object) => workspace.execute(action,args,undefined,{window:'test'})
  assert.deepEqual(run('sources',{}),{folders:['Events','Events/Incoming'],notes:[name]})
  assert.throws(() => run('attachment',{path:'Incoming/Photos/Dot.gif'}))
  assert.throws(() => run('readView',{path:'Incoming/Ignore.view.md'}))
  assert.throws(() => run('csv',{path:'Incoming/Raw.csv'}))
  put('Incoming/Later.md','- [ ] Later witness')
  workspace.poll()
  index.update(['Incoming/Ignore.md','Incoming/Later.md','Incoming/Raw.csv'])
  await t.waitFor(async () => {
    const {items,coverage} = await index.execute('search',{query:'witness'})
    assert.deepEqual(coverage,{indexed:2,total:2,partial:false,indexing:false,skipped:[]})
    assert.deepEqual(items.map(hit => hit.path),[name,'Events/Incoming/Keep.csv'])
  })
  assert.deepEqual((await index.execute('links',{})).items,[])
  assert.deepEqual((await index.execute('tasks',{})).items.map(item => item.path),[name])
  const updates = viewUpdates({tree:[],index:0,connected:true})
  updates.observe('sources',{})
  updates.observe('attachment',{path:'Incoming/Photos/Dot.gif'})
  const refresh = updates.changes({tree:workspace.store.tree(),index:0,connected:true})
  assert.deepEqual(refresh.paths,[])
  assert.deepEqual(refresh.notes,['Events','Events/Incoming',name])

  await file('Events').click()
  await page.locator('.tree-item[title="Events/Incoming"]').click()
  await file('Keep').click()
  await button('Edit Markdown').waitFor()
  await file('Keep').press('Shift+F10')
  assert.equal(await page.locator('#move-destinations [title^="Incoming"]').count(),0)
  await page.keyboard.press('Escape')
  await button('Search Space').click()
  await page.getByRole('combobox',{name:'Search Space'}).fill('witness')
  const hits = page.getByRole('dialog').locator('.excerpt')
  await hits.nth(1).waitFor()
  assert.deepEqual(await hits.allTextContents(),['- [ ] Keep witness','Keep witness'])
  await button('Clear search').click()
  await button('Views').click()
  await page.getByRole('option',{name:'Tasks',exact:true}).click()
  const tasks = page.frameLocator('iframe')
  await tasks.getByRole('combobox',{name:'Due date',exact:true}).selectOption('Any date')
  await tasks.getByText('Keep witness',{exact:true}).waitFor()
  assert.equal(await tasks.getByText(/Skip witness|Later witness/).count(),0)
  const folders = tasks.getByRole('combobox',{name:'Source',exact:true}).locator('option')
  assert.deepEqual(await folders.allTextContents(),['Entire workspace','Events','Events/Incoming'])
  await button('Save view').click()
  assert.deepEqual(await page.locator('.save-view select option').allTextContents(),['Workspace root','Events','Events/Incoming'])
})

test('a saved copy gets a change card and Undo, temporary cleanup does not', async t => {
  const files = Object.fromEntries(Array.from({length:300},(_,i) => ['Incoming/Batch/'+i+'.txt','Sample '+i]))
  const path = 'Incoming/Batch/99.txt'
  const {page,button,file,read} = await windowTest(t,files,{},{
    connect:connectFixture,
    async run({call,completed}) {
      const first = await call({action:'files',args:{inventory:true,folder:'Incoming'}}) as {next:object}
      const last = await call({action:'files',args:{inventory:true,folder:'Incoming',cursor:first.next}}) as {
        items:{path:string,rev:string}[]
      }
      const {rev} = last.items.find(item => item.path === path)!
      await call({action:'read',args:{path,as:'bytes',rev}})
      await call({action:'processed',args:{path,rev}})
      await call({action:'create',op:'copy',requested:true,args:{path:'Chosen.txt',from:{path,rev}}})
      await call({action:'cleanupIncoming',op:'clean',requested:true,args:{items:[{path,rev}],results:[]}})
      completed('Saved and cleared one input.',{id:'done'})
    }
  })
  await file('Incoming').click()
  await file('Batch').click()
  await file('99.txt').click()
  await page.getByText('Sample 99',{exact:true}).waitFor()
  await button('Chat').click()
  await button('Connect Codex').click()
  await page.getByLabel('Message Codex').fill('Save sample 99 and clear its temporary copy.')
  await button('Send').click()
  await page.getByText('Saved and cleared one input.').waitFor()
  await page.getByText('File unavailable.').waitFor()
  assert.equal(await file('99.txt').count(),0)
  assert.equal(await file('98.txt').count(),1)
  assert.equal(read('Chosen.txt'),'Sample 99')
  const changes = page.getByRole('region',{name:'Codex changes'})
  await changes.getByText(/create · Chosen.txt/).waitFor()
  assert.equal(await changes.locator('.change-line').count(),1)
  await changes.getByRole('button',{name:'Undo',exact:true}).click()
  await page.getByRole('dialog',{name:'Confirm deletion'}).getByRole('button',{name:'Delete'}).click()
  await changes.getByRole('button',{name:'Redo',exact:true}).waitFor()
  assert.equal(await file('99.txt').count(),0)
  assert.equal(await file('Chosen.txt').count(),0)
})
