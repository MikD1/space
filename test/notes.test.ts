import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Locator } from 'playwright'
import { openChangeHistory, windowTest } from './browser.ts'

test('navigation and tab restoration keep separate histories without edits', async t => {
  const {page,button,tab,file,service,root} = await windowTest(t,{'Trip.md':'# Trip\n\n[[Books]]','Books.md':'# Books'})
  const head = service.workspace.store.git(['rev-parse','HEAD'])
  await file('Trip').click()
  await button('Edit Markdown').waitFor()
  await file('Books').click()
  await file('Trip').click({modifiers:['Control']})
  await tab('Books').click()
  await button('Back').click()
  await tab('Trip').nth(1).waitFor()
  await page.reload()
  await tab('Trip').nth(1).waitFor()
  assert.equal(await tab('Trip').first().getAttribute('aria-selected'),'true')
  assert.equal(await button('Back').isDisabled(),true)
  await file('Books').click()
  await page.keyboard.press('Alt+ArrowLeft')
  await tab('Trip').nth(1).waitFor()
  await page.keyboard.press('Alt+ArrowRight')
  await tab('Books').waitFor()
  await button('Close Books').click()
  await button('Close Trip').click()
  await button('New note').waitFor()
  await page.reload()
  await button('New note').waitFor()
  assert.ok(existsSync(join(root,'.space/tabs.json')))
  assert.equal(service.workspace.history.rows().length,0)
  assert.deepEqual(service.workspace.store.git(['rev-parse','HEAD']),head)
  assert.equal(service.workspace.store.git(['status','--porcelain']).length,0)
})

test('compare complete versions in the scoped history tab and keep later prose on undo', async t => {
  const {page,button,file,read,service,put} = await windowTest(t,{'Book.md':'First\n','Other.md':'# Other'})
  await file('Book').click()
  const {store} = service.workspace
  service.workspace.execute('editText',{path:'Book.md',base:store.revision('Book.md'),text:'First\nDecision\n'},'change',{window:'test'})
  put('Book.md','First\nDecision\nLater\n')
  service.workspace.poll()
  await page.getByText(/Later/).first().waitFor()
  await openChangeHistory(page)
  await page.getByLabel('History scope').selectOption('Book.md')
  const row = page.locator('.change-line').filter({hasText:'Edit text · You'})
  await row.locator('.disclose').click()
  await button('Previous version').click()
  assert.equal(await row.locator('pre').textContent(),'First\n')
  await button('Compare with current').click()
  await row.getByText(/Later/).waitFor()
  await row.getByRole('button',{name:'Undo'}).click()
  await row.getByRole('button',{name:'Redo'}).waitFor()
  assert.equal(read('Book.md'),'First\nLater\n')
  await button('Back').click()
  await button('Edit Markdown').waitFor()
})

test('file menu, deletion preview and cancellation on a narrow screen', async t => {
  const {page,button,file,read,service} = await windowTest(t,{'A.md':'[[Folder/B]]','Folder/B.md':'# B','Folder/Source.pdf':'original'},
    {viewport:{width:390,height:750}})
  await button('Show Files').click()
  await file('Folder').click()
  await file('Folder').focus()
  await page.keyboard.press('Shift+F10')
  await button('Delete folder').click()
  const dialog = page.getByRole('dialog',{name:'Confirm deletion'})
  await dialog.getByText(/A\.md/).waitFor()
  assert.match(await dialog.innerText(),/1 notes? · 1 other files?/)
  assert.equal(await dialog.locator('details').getAttribute('open'),null)
  await dialog.locator('summary').click()
  await dialog.getByText('Folder/Source.pdf',{exact:true}).waitFor()
  await button('Cancel').click()
  assert.equal(read('Folder/Source.pdf'),'original')
  assert.equal(service.workspace.history.rows().length,0)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
})

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2E9sAAAAASUVORK5CYII='

function insertBoard(editor:Locator, action:'paste'|'drop', count = 1) {
  return editor.evaluate((el,{png,action,count}) => {
    const data = new DataTransfer()
    data.items.add(new File([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],'board.png',{type:'image/png'}))
    for (let i=0;i<count;i++) {
      el.dispatchEvent(action === 'paste'
        ? new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true})
        : new DragEvent('drop',{dataTransfer:data,bubbles:true,cancelable:true}))
    }
  },{png,action,count})
}

test('host image drop, reuse, inert Markdown and synchronized heading validation', async t => {
  const {root,page,file,button,read,service} = await windowTest(t,{
    'Draft.md':'# Draft\n\nBody\n','Taken.md':'# Taken','Ref.md':'[[Draft]]',
    'Unsafe.md':'<img src=x onerror="document.body.textContent=123">\n\n[Unsafe](javascript:alert(1))'
  })
  await file('Unsafe').click()
  await button('Edit Markdown').waitFor()
  assert.equal(await page.locator('main img, main a[href^="javascript:"]').count(),0)
  await file('Draft').click()
  await button('Edit Markdown').click()
  const editor = page.getByRole('textbox',{name:'Markdown'})
  await editor.press('Control+End')
  await page.keyboard.type('More')
  await editor.press('Control+Home')
  await page.keyboard.press('End')
  for (let i=0;i<5;i++) await page.keyboard.press('Backspace')
  await page.keyboard.type('Taken')
  await page.keyboard.press('Enter')
  await page.getByText(/already in use/).first().waitFor()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+s')
  await t.waitFor(() => assert.match(read('Draft.md'),/^# Draft\n[\s\S]*More/))
  assert.equal(read('Taken.md'),'# Taken')
  await page.clock.setFixedTime(new Date('2026-03-15T12:00:00Z'))
  const month = '2026-03'
  const path = '.space/attachments/'+month+'/board.png'
  await insertBoard(editor,'drop')
  await page.keyboard.press('Control+s')
  await t.waitFor(() => assert.ok(read('Draft.md').includes('![board]('+path+')')))
  assert.deepEqual(service.workspace.store.git(['show','HEAD:'+path]),Buffer.from(png,'base64'))
  assert.ok(!existsSync(join(root,'board.png')))
  assert.equal(await file('.space').count(),0)
  await button('Search Space').click()
  await page.getByRole('option',{name:/Show .space folder/}).click()
  for (const folder of ['.space','attachments',month]) await file(folder).click()
  await file('board.png').dragTo(editor)
  await button('Read note').click()
  await page.locator('main img').nth(1).waitFor()
  assert.equal(read('Draft.md').split('('+path+')').length-1,2)
})

test('five rapid pastes with one filename save five distinct images and links', async t => {
  const {page,file,button,read,service} = await windowTest(t,{'Draft.md':''})
  await page.clock.setFixedTime(new Date('2026-03-15T12:00:00Z'))
  await file('Draft').click()
  await button('Edit Markdown').click()
  await insertBoard(page.getByRole('textbox',{name:'Markdown'}),'paste',5)
  const folder = '.space/attachments/2026-03/'
  const names = ['board','board 2','board 3','board 4','board 5']
  const text = names.map(name => '!['+name+']('+folder+encodeURIComponent(name)+'.png)').join('')
  await t.waitFor(() => assert.equal(read('Draft.md'),text),{timeout:7500})
  for (const name of names) assert.deepEqual(service.workspace.store.read(folder+name+'.png'),Buffer.from(png,'base64'))
})

test('paste uses the browser month, protects existing images and repairs paths on move and undo', async t => {
  const folder = '.space/attachments/2026-12/'
  const note = 'Projects/Plan.md'
  const {page,file,button,read,service} = await windowTest(t,{
    [note]:'', [folder+'board.png']:'original', 'photo.png':Buffer.from(png,'base64')
  },{timezoneId:'America/Los_Angeles'})
  await page.clock.setFixedTime(new Date('2027-01-01T00:15:00Z'))
  await file('Projects').click()
  await file('Plan').click()
  await button('Edit Markdown').click()
  const editor = page.getByRole('textbox',{name:'Markdown'})
  await file('photo.png').dragTo(editor)
  await t.waitFor(() => assert.equal(read(note),'![photo](../photo.png)'))
  await editor.press('Control+End')
  await editor.press('Enter')
  await insertBoard(editor,'paste')
  const text = '![photo](../photo.png)\n![board 2](../'+folder+'board%202.png)'
  await t.waitFor(() => assert.equal(read(note),text))
  assert.equal(read(folder+'board.png'),'original')
  assert.deepEqual(service.workspace.store.read(folder+'board 2.png'),Buffer.from(png,'base64'))
  assert.equal(await file('.space').count(),0)
  await button('Read note').click()
  await page.reload()
  await page.locator('main img').nth(1).waitFor()
  await file('Plan').press('Shift+F10')
  await button('Workspace root').click()
  await page.locator('.tree-item[title="Plan.md"]').waitFor()
  assert.equal(read('Plan.md'),text.replaceAll('../',''))
  await button('Undo').click()
  await t.waitFor(() => assert.equal(read(note),text))
})

test('link suggestions distinguish duplicate titles and F2 follows the active note across reload', async t => {
  const {page,button,file,read,tab} = await windowTest(t,{
    'Index.md':'# Index\n\nSee ','A/Book.md':'First','B/Book.md':'Second'
  })
  await file('Index').click()
  await button('Edit Markdown').click()
  const editor = page.getByRole('textbox',{name:'Markdown'})
  await editor.press('Control+End')
  await page.keyboard.type('[[Boo')
  const choices = page.getByRole('option')
  await choices.nth(1).waitFor()
  assert.match((await choices.allTextContents()).join(' '),/Book.*A.*Book.*B/)
  await choices.nth(1).click()
  await button('Read note').click()
  await page.getByRole('link',{name:'Book'}).waitFor()
  assert.match(read('Index.md'),/\[\[B\/Book\]\]/)
  await file('Index').press('F2')
  await page.getByLabel('Rename',{exact:true}).fill('Library')
  await page.getByLabel('Rename',{exact:true}).press('Enter')
  await tab('Library').waitFor()
  await page.reload()
  await page.getByRole('heading',{name:'Library'}).waitFor()
  await page.getByRole('link',{name:'Book'}).click()
  await page.getByText('Second',{exact:true}).waitFor()
  await button('Back').click()
  await tab('Library').waitFor()
})

test('a different note moving into an offline draft path opens a conflict', async t => {
  const {start} = await import('../server/http.ts')
  const {page,button,file,service,root,read} = await windowTest(t,{'A.md':'First','B.md':'Second'})
  await file('A').click()
  await file('B').click()
  await button('Back').click()
  await page.getByText('First',{exact:true}).waitFor()
  await button('Edit Markdown').click()
  await service.close()
  await page.getByText(/Disconnected|Cannot reach/).waitFor()
  await page.getByRole('textbox',{name:'Markdown'}).press('Control+End')
  await page.keyboard.insertText(' LOCAL UNSAVED')
  const w = service.workspace
  const run = (action:string,args:object) => w.execute(action,args,crypto.randomUUID(),{window:'other'}) as {token:string}
  const {token} = run('delete',{path:'A.md',rev:w.store.revision('A.md')})
  run('confirm',{token})
  run('move',{path:'B.md',rev:w.store.revision('B.md'),to:'A.md'})
  const restarted = await start(root, Number(new URL(service.url).port))
  t.after(() => restarted.close())
  await button('Compare').click()
  const dialog = page.getByRole('dialog')
  assert.match(await dialog.innerText(),/LOCAL UNSAVED/)
  assert.match(await dialog.innerText(),/Second/)
  assert.equal(read('A.md'),'Second')
})
