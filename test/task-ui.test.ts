import test from 'node:test'
import assert from 'node:assert/strict'
import { windowTest } from './browser.ts'

for (const touch of [false,true]) test('Apply date in notes and Tasks with ' + (touch ? 'touch' : 'mouse and keyboard'), async t => {
  const {page,button,file,read} = await windowTest(t,{
    'Plans.md':'- [ ] Buy tools 📅 2028-07-26'
  }, {hasTouch:touch})
  await file('Plans').click()
  if (touch) await page.setViewportSize({width:390,height:844})
  for (const tasks of [false,true]) {
    const scope = tasks ? page.frameLocator('iframe') : page
    const dialog = scope.getByRole('dialog',{name:'Set due date'})
    const open = scope.getByRole('button',{name:'Change due date'})
    const apply = scope.getByRole('button',{name:'Apply date'})
    if (tasks) {
      await page.keyboard.press('Control+k')
      await button('Views').click()
      await page.getByRole('option',{name:'Tasks',exact:true}).click()
      await scope.getByRole('combobox',{name:'Due date',exact:true}).selectOption('Any date')
    }
    if (touch) await open.tap()
    else {
      await open.click()
      await page.mouse.move(0,0)
      assert.equal(await apply.evaluate(el => getComputedStyle(el).opacity), '1')
      await apply.hover()
      assert.equal(await apply.evaluate(el => getComputedStyle(el).opacity), '1')
      await dialog.getByRole('button',{name:'Cancel'}).click()
      await open.press('Enter')
      await dialog.waitFor()
      await page.keyboard.press('Escape')
      await dialog.waitFor({state:'hidden'})
      assert.equal(await open.evaluate(el => document.activeElement === el), true)
      await open.press('Enter')
    }
    const date = tasks ? '2028-07-28' : '2028-07-27'
    await dialog.getByLabel('Due date',{exact:true}).fill(date)
    // Apply is enabled once the host acknowledges the new date binding.
    await dialog.getByRole('button',{name:'Apply date',disabled:false}).waitFor()
    if (!touch) {
      await dialog.getByRole('button',{name:'Cancel'}).focus()
      await page.keyboard.press('Shift+Tab')
      assert.equal(await apply.evaluate(el => document.activeElement === el), true)
    }
    assert.equal(await apply.evaluate(el => getComputedStyle(el).opacity), '1')
    if (touch) await apply.tap()
    else if (tasks) await apply.click()
    else await page.keyboard.press('Enter')
    await scope.getByTitle(date).waitFor()
    assert.equal(read('Plans.md'), '- [ ] Buy tools 📅 ' + date)
  }
})

test('open date picker stays in the Tasks frame across resize and on the last row', async t => {
  const {page,button,read} = await windowTest(t,{
    'Plans.md':Array.from({length:20},(_,i) => '- [ ] Plan ' + i + ' 📅 2028-07-26').join('\n')
  },{viewport:{width:1366,height:817}})
  await button('Search Space').click()
  await button('Views').click()
  await page.getByRole('option',{name:'Tasks',exact:true}).click()
  const scope = page.frameLocator('iframe')
  await scope.getByRole('combobox',{name:'Due date',exact:true}).selectOption('Any date')
  const buttons = scope.getByRole('button',{name:'Change due date'})
  const dialog = scope.getByRole('dialog',{name:'Set due date'})
  const fits = async () => {
    const bounds = await dialog.evaluate(async node => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const {top, left, bottom, right} = node.getBoundingClientRect()
      return {top,left,bottom,right,width:innerWidth,height:innerHeight}
    })
    assert.ok(bounds.left >= 0 && bounds.top >= 0 &&
      bounds.right <= bounds.width && bounds.bottom <= bounds.height, JSON.stringify(bounds))
  }
  await buttons.first().click()
  await dialog.getByLabel('Due date').fill('2028-08-03')
  await page.setViewportSize({width:390,height:844})
  await fits()
  await page.setViewportSize({width:320,height:410})
  await fits()
  assert.equal(await dialog.getByLabel('Due date').inputValue(),'2028-08-03')
  await dialog.getByRole('button',{name:'Cancel'}).click()
  await buttons.last().evaluate(node => node.scrollIntoView({block:'end'}))
  await buttons.last().click()
  await fits()
  await dialog.getByRole('button',{name:'Remove date'}).click()
  await scope.getByRole('button',{name:'Set due date'}).waitFor()
  assert.ok(read('Plans.md').endsWith('- [ ] Plan 19'))
})

test('Moscow daily tasks survive a lost reply, saved filters and New Year', async t => {
  const {page,button,tab,file,read,service} = await windowTest(t,{
    'Projects/Apartment.md': [
      '# Apartment', '### Kitchen', '- [ ] Choose a faucet 📅 2026-12-31',
      '- [x] Measure opening 📅 2026-12-31', '- [ ] No date'
    ].join('\n'),
    'Another.md':'- [ ] Other task 📅 2026-12-31'
  }, {timezoneId:'Europe/Moscow'})
  await page.clock.install({time: new Date('2026-12-30T21:15:00Z')})
  await button('Search Space').click()
  await button('Views').click()
  await page.getByRole('option',{name:'Tasks',exact:true}).click()
  const scope = page.frameLocator('iframe')
  const control = (name:string) => scope.getByRole('button',{name,exact:true})
  await control('Choose a faucet').waitFor()
  const filter = (name:string) => scope.getByRole('combobox',{name,exact:true})
  await filter('Source').selectOption('Projects')
  await control('Other task').waitFor({state:'detached'})
  await control('Choose a faucet').waitFor()
  assert.equal(await scope.locator('.task-count').textContent(),'1')
  assert.equal(await scope.locator('header time').getAttribute('datetime'),'2026-12-31')
  await control('Change due date').focus()
  assert.equal(await control('Change due date').evaluate(el => getComputedStyle(el).opacity),'1')
  await page.keyboard.press('Enter')
  await scope.getByRole('button',{name:'Today',pressed:true}).waitFor()
  await page.keyboard.press('Escape')
  await button('Save view').click()
  const save = page.getByRole('dialog',{name:'Save view'})
  assert.equal(await save.getByLabel('Name').evaluate(el => document.activeElement === el),true)
  await save.getByLabel('Name').fill('Morning')
  await save.getByRole('button',{name:'Save'}).click()
  await tab('Morning').waitFor()
  await control('Choose a faucet').waitFor()
  assert.deepEqual(JSON.parse(read('Morning.view.md').split('- Settings: ')[1]),
    {folder:'Projects',date:'Today',status:'Open',group:'Note'})
  const ids:string[] = []
  await page.route('**/api', async route => {
    const data = route.request().postDataJSON()
    if (data.action !== 'task') return route.fallback()
    ids.push(data.op)
    if (ids.length > 1) return route.fallback()
    const result = await route.fetch()
    assert.ok(result.ok())
    return route.abort('failed')
  })
  await control('Postpone one day').click()
  await control('Choose a faucet').waitFor({state:'detached'})
  await scope.getByText('No tasks match these filters.').waitFor()
  await button('Undo').click()
  assert.equal(ids.length,2)
  assert.equal(ids[0],ids[1])
  await control('Choose a faucet').waitFor()
  assert.match(read('Projects/Apartment.md'), /Choose a faucet 📅 2026-12-31/)
  await button('Redo').click()
  await control('Choose a faucet').waitFor({state:'detached'})
  assert.match(read('Projects/Apartment.md'), /Choose a faucet 📅 2027-01-01/)
  assert.equal(service.workspace.history.rows().filter(row => row.action === 'task').length,1)
  await filter('Due date').selectOption('Tomorrow')
  await control('Choose a faucet').waitFor()
  await filter('Group by').selectOption('Heading')
  await scope.getByRole('heading', {name:'Kitchen'}).waitFor()
  await filter('Due date').selectOption('Any date')
  await control('No date').waitFor()
  await filter('Status').selectOption('Completed')
  await control('Measure opening').waitFor()
  await filter('Status').selectOption('All tasks')
  await control('No date').waitFor()
  await filter('Group by').selectOption('Due date')
  await scope.getByRole('heading', {name:'No due date'}).waitFor()
  await filter('Due date').selectOption('No due date')
  await control('Choose a faucet').waitFor({state:'detached'})
  await control('No date').waitFor()
  await control('Restore saved filters').click()
  await scope.getByText('No tasks match these filters.').waitFor()
  assert.equal(await filter('Due date').inputValue(), 'Today')
  await page.clock.fastForward('23:45:01')
  await control('Choose a faucet').waitFor()
  await page.reload()
  await tab('Morning').waitFor()
  await control('Choose a faucet').waitFor()
  assert.equal(await filter('Source').inputValue(), 'Projects')
  await file('Morning').focus()
  await page.keyboard.press('Shift+F10')
  await button('Delete view').click()
  await button('Delete').click()
  await tab('Tasks').waitFor()
  assert.equal(await filter('Source').inputValue(),'Projects')
  await control('Choose a faucet').waitFor()
  await button('Undo').click()
  await file('Morning').waitFor()
  await file('Morning').click()
  await control('Return to built-in Tasks').click()
  await tab('Tasks').waitFor()
  await control('Choose a faucet').waitFor()
  await control('Other task').waitFor({state:'detached'})
  assert.equal(await filter('Source').inputValue(),'')
})

test('jump to a task, change its date in the note, return to the same scroll and filters', async t => {
  const {page,button,read,put,service} = await windowTest(t,{
    'Inbox.md': Array.from({length:70}, (_,i) => '- [ ] Task ' + i).join('\n')
  })
  await page.keyboard.press('Control+k')
  await button('Views').click()
  await page.getByRole('option',{name:'Tasks',exact:true}).click()
  const scope = page.frameLocator('iframe')
  const control = (name:string) => scope.getByRole('button',{name,exact:true})
  await control('Show all tasks').click()
  const list = scope.locator('html')
  await control('Task 59').scrollIntoViewIfNeeded()
  const scroll = await list.evaluate(node => node.scrollTop)
  assert.ok(scroll > 0)
  await control('Task 59').click()
  const selected = page.locator('.note .source-hit')
  await selected.waitFor()
  assert.match(await selected.innerText(), /Task 59/)
  assert.equal(await page.evaluate(() => getSelection()?.toString()), 'Task 59')
  await selected.getByRole('button',{name:'Set due date'}).click()
  await button('Tomorrow').click()
  await selected.getByRole('button',{name:'Change due date'}).waitFor()
  assert.match(read('Inbox.md'), /Task 59 📅 \d{4}-\d{2}-\d{2}/)
  await button('Back').click()
  await list.locator('.source-hit').waitFor()
  // The frame restores scroll in a ResizeObserver after the rows appear.
  await page.mainFrame().childFrames()[0].waitForFunction(y => document.documentElement.scrollTop === y, scroll)
  assert.equal(await list.evaluate(node => node.scrollTop),scroll)
  assert.equal(await scope.getByRole('combobox',{name:'Status'}).inputValue(),'All tasks')
  await scope.getByRole('checkbox',{name:'Complete Task 59',exact:true}).click()
  await scope.getByRole('checkbox',{name:'Reopen Task 59',exact:true}).waitFor()
  assert.match(read('Inbox.md'), /\[x\] Task 59 📅/)
  put('Fresh.md','- [ ] Added elsewhere')
  service.workspace.poll()
  await control('Added elsewhere').waitFor()
})

test('the date picker closes on external replacement in both reading mode and Tasks', async t => {
  const {page,button,file,read,put,service} = await windowTest(t,{
    'Plans.md':'- [ ] Buy tools 📅 2028-07-26'
  })
  await file('Plans').click()
  for (const [view,text] of [['reader','Sell house'],['tasks','Cancel sale']]) {
    const scope = view === 'tasks' ? page.frameLocator('iframe') : page
    const dialog = scope.getByRole('dialog',{name:'Set due date'})
    if (view === 'tasks') {
      await page.keyboard.press('Control+k')
      await button('Views').click()
      await page.getByRole('option',{name:'Tasks',exact:true}).click()
      await scope.getByRole('combobox',{name:'Due date',exact:true}).selectOption('Any date')
    }
    await scope.getByRole('button',{name:'Change due date'}).click()
    await dialog.waitFor()
    if (view === 'tasks') {
      put('Unrelated/Note.md','No tasks.')
      service.workspace.poll()
      await scope.locator('option[value="Unrelated"]').waitFor({state:'attached'})
      assert.equal(await dialog.isVisible(),true)
    }
    const replacement = '- [ ] ' + text + ' 📅 2028-07-26'
    put('Plans.md',replacement)
    service.workspace.poll()
    await scope.getByText(text,{exact:true}).waitFor()
    await dialog.waitFor({state:'hidden'})
    assert.equal(read('Plans.md'),replacement)
  }
  assert.ok(service.workspace.history.rows().every(r => r.origin === 'External'))
})

test('Tasks can reach every row past the SDK action limit and return to the same list', async t => {
  const count = 520
  const lines = Array.from({length:count}, (_,i) => '- [ ] Order ' + i + ' 📅 2029-01-03')
  const {page,button,read} = await windowTest(t,{'Orders.md':lines.join('\n')},{viewport:{width:320,height:680}})
  await button('Search Space').click()
  await button('Views').click()
  await page.getByRole('option',{name:'Tasks',exact:true}).click()
  const scope = page.frameLocator('iframe')
  const control = (name:string) => scope.getByRole('button',{name,exact:true})
  const due = scope.getByRole('combobox',{name:'Due date'})
  await due.selectOption('Any date')
  await control('Order 99').waitFor()
  assert.equal(await scope.locator('html').evaluate(node => node.clientWidth === node.scrollWidth),true)
  await control('Load more tasks').click()
  await control('Order 199').waitFor()
  await control('Load more tasks').click()
  await control('Order 299').waitFor()
  await control('Next tasks').click()
  await control('Order 399').waitFor()
  await control('Load more tasks').click()
  await control('Order 499').waitFor()
  await control('Load more tasks').click()
  await control('Order 519').waitFor()
  await scope.getByRole('checkbox',{name:'Complete Order 519',exact:true}).click()
  await control('Order 519').waitFor({state:'detached'})
  assert.match(read('Orders.md'),/\[x\] Order 519/)
  await control('Previous tasks').click()
  await control('Order 0').waitFor()
  await control('Order 299').waitFor()
  assert.equal(await scope.getByRole('alert',{includeHidden:true}).textContent(),'')
})

test('saved task actions keep their labels on one line as the window narrows', async t => {
  const {page,file} = await windowTest(t,{
    'Projects/Studio.md':'- [ ] Print samples',
    'Production.view.md':'- View: tasks\n- Settings: {"folder":"Projects","date":"Any date","group":"Due date"}\n'
  })
  await file('Production').click()
  const scope = page.frameLocator('iframe')
  const restore = scope.getByRole('button',{name:'Restore saved filters'})
  await restore.waitFor()
  for (const width of [1280,390,320]) {
    await page.setViewportSize({width,height:800})
    for (const button of [restore,scope.getByRole('button',{name:'Return to built-in Tasks'})]) {
      const fits = await button.evaluate(node => {
        const rect = node.getBoundingClientRect()
        return rect.height < 2 * parseFloat(getComputedStyle(node).lineHeight) &&
          rect.left >= 0 && rect.right <= document.documentElement.clientWidth && node.scrollWidth <= node.clientWidth
      })
      assert.ok(fits,`${await button.textContent()} should fit on one line at ${width}px`)
    }
  }
})

test('incomplete task settings use valid choices and keep the original file unchanged', async t => {
  const fileName = 'Incomplete.view.md'
  const original = '- View: tasks\n- Settings: {"date":"Any date","group":"missing"}\n'
  const {page,file,read} = await windowTest(t,{'Plans.md':'- [ ] Buy tools', [fileName]:original})
  await file('Incomplete').click()
  const scope = page.frameLocator('iframe')
  await scope.getByRole('button',{name:'Buy tools'}).waitFor()
  assert.equal(await scope.getByRole('combobox',{name:'Group by'}).inputValue(),'Note')
  assert.equal(await scope.getByRole('combobox',{name:'Status'}).inputValue(),'Open')
  await scope.getByRole('button',{name:'Return to built-in Tasks'}).click()
  await scope.getByRole('heading',{name:'Tasks',exact:true}).waitFor()
  assert.equal(read(fileName),original)
})
