import test from 'node:test'
import assert from 'node:assert/strict'
import { start } from '../server/http.ts'
import { openChangeHistory, windowTest } from './browser.ts'

const wait = {timeout: 7500}

test('brief typing pauses, blur and shortcuts save quietly until leaving the note', async t => {
  const {page,button,file,read,service} = await windowTest(t,{'Trip.md':'Plan '})
  await file('Trip').click()
  await button('Edit Markdown').click()
  const editor = page.getByRole('textbox',{name:'Markdown'})
  await editor.press('Control+End')
  const {store,history} = service.workspace
  const head = store.git(['rev-parse','HEAD'])
  for (const [input,expected] of [['a','a'],['b','ab'],['cdef','abcdef']]) {
    await page.keyboard.type(input)
    await t.waitFor(() => assert.equal(read('Trip.md'),'Plan ' + expected),wait)
    service.workspace.poll()
    assert.equal(await button('Save').count(),0)
    assert.equal(await page.locator('.nav [role=status],.toast').count(),0)
    assert.equal(history.rows().length,0)
    assert.deepEqual(store.git(['rev-parse','HEAD']),head)
  }

  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+s')
  await t.waitFor(() => assert.equal(read('Trip.md'),'Plan ab'),wait)
  await editor.press('Control+End')
  await page.keyboard.insertText('c')
  await button('Chat').focus()
  await t.waitFor(() => assert.equal(read('Trip.md'),'Plan abc'),wait)
  assert.equal(history.rows().length,0)
  await openChangeHistory(page)
  await page.locator('.history .change-line').waitFor()
  assert.equal(history.rows().length,1)
  assert.deepEqual(history.detail(history.rows()[0].id),[{path:'Trip.md',before:'Plan ',after:'Plan abc'}])
  await button('Back').click()
  await button('Read note').click()
  await button('Edit Markdown').waitFor()
  assert.equal(history.rows().length,1)
})

test('Change history from the overlay waits for the save triggered by opening it', async t => {
  const {page,button,file,read} = await windowTest(t,{'Trip.md':'Plan'})
  await file('Trip').click()
  await button('Edit Markdown').click()
  const editor = page.getByRole('textbox',{name:'Markdown'})
  await editor.press('Control+End')
  const started = Promise.withResolvers<void>(), finish = Promise.withResolvers<void>()
  await page.route('**/api',async route => {
    if (route.request().postDataJSON().action === 'writeDraft') {
      started.resolve()
      await finish.promise
    }
    await route.fallback()
  })
  await page.keyboard.insertText(' ahead')
  await page.keyboard.press('Control+k')
  await started.promise
  await page.getByRole('option',{name:'Change history',exact:true}).click()
  assert.ok(await page.getByRole('dialog',{name:'Search Space'}).isVisible())
  finish.resolve()
  await page.locator('.history .change-line').waitFor()
  assert.equal(read('Trip.md'),'Plan ahead')
})

test('typing keeps the earlier task notification and its Undo target', async t => {
  const {page,button,file,read,service} = await windowTest(t,{'Trip.md':'- [ ] Pack\n\nPlan'})
  await file('Trip').click()
  await page.getByRole('checkbox',{name:'Complete Pack'}).click()
  await page.getByRole('checkbox',{name:'Reopen Pack'}).waitFor()
  const notice = page.locator('.toast')
  await notice.getByText('Task completed').waitFor()
  await button('Edit Markdown').click()
  const editor = page.getByRole('textbox',{name:'Markdown'})
  await editor.press('Control+End')
  await page.keyboard.insertText(' for two')
  await page.keyboard.press('Control+s')
  await t.waitFor(() => assert.equal(read('Trip.md'),'- [x] Pack\n\nPlan for two'),wait)
  await notice.getByText('Task completed').waitFor()
  await page.keyboard.insertText(' now')
  await notice.getByRole('button',{name:'Undo'}).click()
  await notice.getByRole('button',{name:'Redo'}).waitFor()
  assert.equal(read('Trip.md'),'- [ ] Pack\n\nPlan for two now')
  assert.deepEqual(service.workspace.history.rows().map(r => [r.action,r.state]),[['editText','Applied'],['task','Undone']])
})

test('disk and history failures keep the editor open with separate retry actions', async t => {
  const {page,button,file,read,service} = await windowTest(t,{'Note.md':'Draft'},{viewport:{width:360,height:720}})
  await button('Show Files').click()
  await file('Note').click()
  await button('Edit Markdown').click()
  const editor = page.getByRole('textbox',{name:'Markdown'})
  await editor.press('Control+End')
  let reject = 'writeDraft'
  await page.route('**/api',route => {
    const {action,args} = route.request().postDataJSON()
    return action === reject ? route.fulfill({status:400,json:{error:'Injected error for ' + (args.text || args.path)}})
      : route.fallback()
  })
  await page.keyboard.insertText(' here')
  await page.keyboard.press('Control+s')
  const warning = page.getByRole('alert')
  await warning.filter({hasText:'Could not save.'}).waitFor()
  assert.equal(read('Note.md'),'Draft')
  await page.keyboard.insertText('!')
  await button('Close Note').click()
  await editor.getByText('Draft here!').waitFor()
  await warning.filter({hasText:'Injected error for Draft here!'}).waitFor()
  assert.equal(await page.evaluate(() => window.dispatchEvent(new Event('beforeunload',{cancelable:true}))),false)
  reject = 'finishDraft'
  await button('Retry').click()
  await warning.waitFor({state:'detached'})
  assert.equal(read('Note.md'),'Draft here!')
  await button('Close Note').click()
  await warning.filter({hasText:'Could not add the saved file to history.'}).waitFor()
  assert.ok(await editor.isVisible())
  assert.equal(service.workspace.history.rows().length,0)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  reject = ''
  await button('Retry').click()
  await warning.waitFor({state:'detached'})
  await button('Close Note').click()
  await button('Open note').waitFor()
  assert.equal(service.workspace.history.rows().length,1)
})

test('a lost disk reply retains newer typing and a delayed finish publishes the last edit too', {timeout:20000}, async t => {
  const {page,button,file,read,service} = await windowTest(t,{'Trip.md':'Plan'})
  await file('Trip').click()
  await button('Edit Markdown').click()
  const editor = page.getByRole('textbox',{name:'Markdown'})
  await editor.press('Control+End')
  const firstWrite = Promise.withResolvers<void>(), finish = Promise.withResolvers<void>()
  const loseReply = Promise.withResolvers<void>(), finishReply = Promise.withResolvers<void>()
  let writes = 0, finishes = 0
  await page.route('**/api',async route => {
    const {action} = route.request().postDataJSON()
    if (action === 'writeDraft' && ++writes === 1) {
      await route.fetch()
      firstWrite.resolve()
      await loseReply.promise
      return route.abort()
    }
    if (action === 'finishDraft' && ++finishes === 1) {
      const response = await route.fetch()
      finish.resolve()
      await finishReply.promise
      return route.fulfill({response})
    }
    await route.fallback()
  })
  await page.keyboard.insertText(' A')
  await page.keyboard.press('Control+s')
  await firstWrite.promise
  await page.keyboard.insertText(' B')
  loseReply.resolve()
  await t.waitFor(() => assert.equal(read('Trip.md'),'Plan A B'),wait)
  assert.equal(await button('Compare').count(),0)
  await button('Read note').click()
  await finish.promise
  await editor.press('Control+End')
  await page.keyboard.insertText(' C')
  finishReply.resolve()
  await button('Edit Markdown').waitFor()
  assert.equal(read('Trip.md'),'Plan A B C')
  assert.equal(finishes,2)
  assert.equal(service.workspace.history.rows().length,2)
})

test('closing after Undo reconciles a lost disk reply before treating the editor as clean', {timeout:20000}, async t => {
  const {page,button,file,read,service} = await windowTest(t,{'A.md':'a'})
  await file('A').click()
  await button('Edit Markdown').click()
  const editor = page.getByRole('textbox',{name:'Markdown'})
  await editor.press('Control+End')
  const written = Promise.withResolvers<void>(), loseReply = Promise.withResolvers<void>()
  let loseSnapshot = false
  await page.route('**/api', async route => {
    const {action,args} = route.request().postDataJSON()
    if (action === 'snapshot' && loseSnapshot) {
      loseSnapshot = false
      return route.abort()
    }
    if (action === 'writeDraft' && args.text === 'aHello') {
      await route.fetch()
      written.resolve()
      await loseReply.promise
      loseSnapshot = true
      return route.abort()
    }
    return route.fallback()
  })
  await page.keyboard.insertText('Hello')
  await page.keyboard.press('Control+s')
  await written.promise
  await page.keyboard.press('Control+z')
  assert.equal(await editor.textContent(),'a')
  assert.equal(read('A.md'),'aHello')
  await button('Close A').click()
  loseReply.resolve()
  await button('Open note').waitFor()
  assert.equal(read('A.md'),'a')
  assert.deepEqual(service.workspace.store.draftWrites(),[])
  assert.equal(service.workspace.history.rows().length,0)
})

test('a slow tab save never leaves the previous editor accepting keystrokes', {timeout:20000}, async t => {
  const {page,button,file,tab,read} = await windowTest(t,{'Plan.md':'Plan','Other.md':'Other'})
  await file('Plan').click()
  await button('Edit Markdown').click()
  await file('Other').click({modifiers:['Control']})
  await button('Edit Markdown').click()
  const editor = page.getByRole('textbox',{name:'Markdown'})
  await editor.getByText('Other').waitFor()
  const saving = Promise.withResolvers<void>(), proceed = Promise.withResolvers<void>()
  await page.route('**/api', async route => {
    const {action,args} = route.request().postDataJSON()
    if (action === 'saveTabs' && args.active === 0) {
      saving.resolve()
      await proceed.promise
    }
    return route.fallback()
  })
  await tab('Plan').click()
  await saving.promise
  try {
    await editor.getByText('Plan').waitFor()
    await editor.press('Control+End')
    await page.keyboard.insertText(' today')
  } finally { proceed.resolve() }
  await page.keyboard.press('Control+s')
  await t.waitFor(() => assert.equal(read('Plan.md'),'Plan today'),wait)
  assert.equal(read('Other.md'),'Other')
})

test('sustained typing reaches disk within two seconds and edits during navigation survive', {timeout:20000}, async t => {
  const {page,button,file,read,service} = await windowTest(t,{'Plan.md':'Plan','Other.md':'Other'})
  await file('Plan').click()
  await button('Edit Markdown').click()
  const editor = page.getByRole('textbox',{name:'Markdown'})
  await editor.press('Control+End')
  await page.clock.install({time:new Date('2026-01-02T10:00:00Z')})
  await page.clock.pauseAt(new Date('2026-01-02T10:01:00Z'))
  for (const word of [' a',' day',' at',' the',' beach']) {
    await page.keyboard.insertText(word)
    await page.clock.fastForward(400)
  }
  await t.waitFor(() => assert.equal(read('Plan.md'),'Plan a day at the beach'),wait)
  await page.clock.resume()
  assert.equal(service.workspace.history.rows().length,0)
  const loading = Promise.withResolvers<void>(), proceed = Promise.withResolvers<void>()
  await page.route('**/api', async route => {
    const request = route.request().postDataJSON()
    if (request.action === 'read' && request.args.path === 'Other.md') {
      loading.resolve()
      await proceed.promise
    }
    return route.fallback()
  })
  await file('Other').click()
  await loading.promise
  await editor.press('Control+End')
  await page.keyboard.insertText(' tomorrow')
  proceed.resolve()
  await button('Edit Markdown').waitFor()
  assert.equal(read('Plan.md'),'Plan a day at the beach tomorrow')
  assert.equal(service.workspace.history.rows().length,2)
})

test('an offline draft reconnects, saves and publishes on close without further typing',async t => {
  const {page,button,file,read,service,root} = await windowTest(t,{'Note.md':'Before'})
  await file('Note').click()
  await button('Edit Markdown').click()
  const editor = page.getByRole('textbox',{name:'Markdown'})
  await editor.press('Control+End')
  await service.close()
  await page.getByText(/Disconnected|Cannot reach/).waitFor()
  await page.keyboard.insertText(' after')
  await page.keyboard.press('Control+s')
  assert.equal(read('Note.md'),'Before')
  const next = await start(root, Number(new URL(service.url).port))
  t.after(() => next.close())
  await t.waitFor(() => assert.equal(read('Note.md'),'Before after'),wait)
  await page.getByRole('alert').waitFor({state:'detached'})
  await button('Close Note').click()
  await button('Open note').waitFor()
  assert.equal(next.workspace.history.rows().length,1)
})

test('a heading rename repairs self-links, follows duplicate tabs and retains its own notification',async t => {
  const {page,button,file,tab,read,service} = await windowTest(t,{'Note.md':'# Note\n\n[[Note]]'})
  await file('Note').click()
  await file('Note').click({modifiers:['Control']})
  await tab('Note').nth(1).waitFor()
  await button('Edit Markdown').click()
  const editor = page.getByRole('textbox',{name:'Markdown'})
  await editor.press('Control+End')
  await page.keyboard.insertText(' later')
  await page.keyboard.press('Control+s')
  await t.waitFor(() => assert.equal(read('Note.md'),'# Note\n\n[[Note]] later'),wait)
  await editor.press('Control+Home')
  await editor.press('End')
  await page.keyboard.type('s')
  await page.keyboard.press('Control+s')
  await tab('Notes').nth(1).waitFor()
  await page.locator('.toast').getByText(/Notes\.md/).waitFor()
  await editor.getByText(/\[\[Notes\]\] later/).waitFor()
  assert.equal(read('Notes.md'),'# Notes\n\n[[Notes]] later')
  await tab('Notes').first().click()
  await page.getByRole('link',{name:'Notes'}).waitFor()
  assert.equal(service.workspace.history.rows().length,2)
  assert.equal(service.workspace.history.rows()[0].moves?.[0].to,'Notes.md')
})
