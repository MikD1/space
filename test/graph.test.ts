import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { windowTest } from './browser.ts'

const kyoto = 'Places/Kyoto.md', trip = 'Projects/Trip.md'
const files = {
  [kyoto]:'# Kyoto\n\nSee [[Places/Nara]] and [[Missing]].',
  'Archive/Kyoto.md':'# Kyoto',
  'Places/Nara.md':'# Nara',
  [trip]:'# Trip\n\n🚆 Go to [[Places/Kyoto]].\n\nStay in [the city](../Places/Kyoto.md) for a week.'
}

async function graph(t:test.TestContext, notes:Record<string,string|Buffer> = files, width = 1350,
    holdSecondPage?:Promise<void>) {
  const app = await windowTest(t,notes,{viewport:{width,height:840}})
  if (holdSecondPage) await app.page.route('**/api',async route => {
    const {action,args} = route.request().postDataJSON()
    if (action === 'links' && args.cursor === 200) await holdSecondPage
    await route.fallback()
  })
  await app.button('Search Space').click()
  await app.button('Views').click()
  await app.page.getByRole('option',{name:'Knowledge Graph',exact:true}).click()
  const view = app.page.frameLocator('iframe')
  if (!holdSecondPage) {
    await view.locator('#legend .stats').waitFor()
    await view.locator('#scan').waitFor({state:'hidden'})
  }
  const canvas = view.locator('#canvas'), panel = view.locator('#panel'), query = view.locator('#query')
  const toggle = view.getByRole('button',{name:'Toggle links panel'})
  const choose = async (term:string) => {
    await query.fill(term)
    await query.press('Enter')
  }
  return {...app,view,canvas,panel,query,toggle,choose}
}

test('only the links button changes the map width, including with an empty selection and after Back',async t => {
  const {page,button,service,view,canvas,panel,toggle,query,choose} = await graph(t)
  const target = view.locator('.node[data-id="Places/Kyoto.md"]')
  const closed = await canvas.boundingBox()
  assert.equal(await view.locator('.node[aria-pressed=true]').count(),0)
  assert.ok(await panel.isHidden())
  await target.locator('.orb').click()
  assert.equal(await target.getAttribute('aria-pressed'),'true')
  assert.ok(await panel.isHidden())
  assert.deepEqual(await canvas.boundingBox(),closed)
  await toggle.click()
  await view.getByText('1 note · 2 mentions').waitFor()
  const open = await canvas.boundingBox()
  assert.ok(open!.width < closed!.width)
  const before = await target.getAttribute('transform')
  await page.mouse.move(open!.x+6,open!.y+open!.height/2)
  await page.mouse.down()
  await page.mouse.move(open!.x+28,open!.y+open!.height/2)
  await page.mouse.up()
  assert.equal(await target.getAttribute('aria-pressed'),'true')
  assert.notEqual(await target.getAttribute('transform'),before)
  await view.locator('#plus').click()
  const scale = await view.locator('#scale').textContent()
  const position = await target.getAttribute('transform')
  await canvas.click({position:{x:6,y:open!.height/2}})
  assert.equal(await target.getAttribute('aria-pressed'),'false')
  assert.ok(await panel.isVisible())
  assert.equal(await panel.textContent(),'')
  assert.deepEqual(await canvas.boundingBox(),open)
  assert.equal(await target.getAttribute('transform'),position)
  await choose('Archive/Kyoto')
  await view.getByText('No backlinks',{exact:true}).waitFor()
  await query.press('Escape')
  assert.equal(await panel.textContent(),'')
  await query.fill('Kyoto')
  await query.press('ArrowDown')
  await query.press('Enter')
  await panel.getByText(kyoto,{exact:true}).waitFor()
  assert.deepEqual(await canvas.boundingBox(),open)
  await view.locator('.passage').filter({hasText:'Stay in'}).click()
  await page.waitForFunction(() => window.getSelection()?.toString() === 'the city')
  await button('Back').click()
  await view.getByText('1 note · 2 mentions').waitFor()
  assert.equal(await view.locator('#scale').textContent(),scale)
  assert.deepEqual(await canvas.boundingBox(),open)
  assert.equal(await target.getAttribute('transform'),position)
  await view.locator('#outgoing').click()
  await panel.getByText('Missing.md',{exact:true}).waitFor()
  assert.equal(await view.locator('#outgoing .count').textContent(),'1')
  await view.locator('#local').click()
  assert.equal(await view.locator('.node').count(),3)
  await toggle.click()
  assert.ok(await panel.isHidden())
  assert.equal(await target.getAttribute('aria-pressed'),'true')
  assert.equal(service.workspace.history.rows().length,0)
})

test('links and selection follow a move, undo and external changes without closing the panel',async t => {
  const {page,service,put,view,panel,toggle,choose} = await graph(t)
  await toggle.click()
  assert.ok(await panel.isVisible())
  assert.equal(await panel.textContent(),'')
  await choose(kyoto)
  await view.locator('#open:enabled').waitFor()
  // The index can report the new path before the window has received its move event.
  const release = Promise.withResolvers<void>()
  await page.route('**/api',async route => {
    if (route.request().postDataJSON().action === 'snapshot') await release.promise
    await route.fallback()
  })
  const to = 'Places/City.md'
  const {change} = await service.execute('manual','move',{
    path:kyoto,to,base:service.workspace.store.revision(kyoto)
  },'rename') as {change:{id:string}}
  try {
    await view.locator('.node[data-id="Places/City.md"]').waitFor()
    assert.ok(await panel.isVisible())
  } finally {release.resolve()}
  await panel.getByText(to,{exact:true}).waitFor()
  await view.getByText('1 note · 2 mentions').waitFor()
  await service.execute('manual','undo',{id:change.id},'undo')
  await panel.getByText(kyoto,{exact:true}).waitFor()
  put(trip,'No more links')
  service.workspace.poll()
  await view.getByText('No backlinks',{exact:true}).waitFor()
  put(trip,Buffer.from([255]))
  service.workspace.poll()
  await view.locator('#scan').filter({hasText:trip}).waitFor()
  await view.getByText('No backlinks found yet').waitFor()
  put(trip,'Back to [[Places/Kyoto]]')
  service.workspace.poll()
  await view.getByText('1 note · 1 mention',{exact:true}).waitFor()
  assert.equal(await view.locator('#scan').textContent(),'')
})

test('a folded group shows the source passage if its target disappears',async t => {
  const {root,service,view,toggle,choose} = await graph(t,{'A.md':'See [[B]] here.','B.md':'# B'})
  await toggle.click()
  await choose('A.md')
  await view.getByRole('button',{name:'Collapse B'}).click()
  assert.equal(await view.locator('.passage').count(),0)
  unlinkSync(join(root,'B.md'))
  service.workspace.poll()
  await view.getByText('Unresolved links').waitFor()
  await view.locator('.missing .passage').filter({hasText:'See B here.'}).waitFor()
})

test('a note can be selected before the last page of links arrives',async t => {
  const release = Promise.withResolvers<void>()
  const {view,toggle,query,panel} = await graph(t,{'A.md':'[[B]]\n\n'.repeat(201),'B.md':'# B'},1200,release.promise)
  try {
    await view.locator('#legend .stats').waitFor()
    await toggle.click()
    await query.fill('B.md')
    await view.getByRole('option',{name:/B\.md/}).waitFor()
    await query.press('Enter')
    await panel.getByText('B.md',{exact:true}).waitFor()
    assert.ok(await view.locator('#scan').isVisible())
    assert.ok(await panel.getByText('No backlinks',{exact:true}).isHidden())
  } finally {release.resolve()}
  await view.getByText('1 note · 201 mentions').waitFor()
  assert.equal(await view.locator('#notePath').textContent(),'B.md')
})

test('search and passages span the whole workspace beyond the map and API page limits',async t => {
  const notes = Object.fromEntries(Array.from({length:210},(_,i) => ['Note'+i+'.md','']))
  notes['Zebra.md'] = ''
  notes['Plan.md'] = 'Visit [[Zebra]]\n\n'.repeat(200)+'Finally [[Zebra]]'
  const {view,toggle,choose,button,page} = await graph(t,notes,360)
  await view.getByText('Showing 180 of 212 notes').waitFor()
  await view.locator('.edge[data-b="Zebra.md"]').waitFor({state:'attached'})
  await toggle.press('Enter')
  await choose('Note99.md')
  await view.getByText('No backlinks',{exact:true}).waitFor()
  await choose('Zebra')
  await view.getByText('1 note · 201 mentions').waitFor()
  assert.equal(await view.locator('.node[aria-pressed=true]').getAttribute('data-id'),'Zebra.md')
  const next = view.getByRole('button',{name:'Next',exact:true})
  for (let i=0;i<5;i++) await next.press('Enter')
  const last = view.locator('.passage').filter({hasText:'Finally'})
  await last.waitFor()
  assert.equal(await view.locator('.passage').count(),1)
  assert.ok(await next.isDisabled())
  assert.ok(await view.locator('html').evaluate(node => node.scrollWidth === node.clientWidth))
  await last.click()
  await page.waitForFunction(() => window.getSelection()?.toString() === 'Zebra')
  await button('Back').click()
  await view.getByText('1 note · 201 mentions').waitFor()
  assert.ok(await last.isVisible())
  assert.ok(await next.isDisabled())
})

test('a saved graph keeps its own panel and focus while the original still opens on the whole map',async t => {
  const {page,button,file,view,query,toggle,panel,read,root} = await graph(t)
  await toggle.click()
  await page.keyboard.press('/')
  assert.ok(await query.evaluate(input => document.activeElement === input))
  await query.fill(kyoto)
  await query.press('Enter')
  await view.locator('#local').click()
  await view.locator('#open:enabled').waitFor()
  await button('Save view').click()
  const modal = page.getByRole('dialog',{name:'Save view'})
  await modal.getByLabel('Name').fill('Kyoto map')
  await modal.getByRole('button',{name:'Save view'}).click()
  await file('Kyoto map').waitFor()
  assert.match(read('Kyoto map.view.md'),/"source":"Places\/Kyoto.md"/)
  assert.ok(!existsSync(join(root,'.space/views/graph')))
  await button('Back').click()
  await panel.getByText(kyoto,{exact:true}).waitFor()
  await page.getByRole('tab',{name:'Knowledge Graph',exact:true}).waitFor()
  await button('Search Space').click()
  await button('Views').click()
  await page.getByRole('option',{name:'Knowledge Graph',exact:true}).click()
  await view.locator('#all[aria-pressed=true]').waitFor()
  await view.locator('#legend .stats').waitFor()
  assert.ok(await panel.isHidden())
  assert.equal(await view.locator('.node[aria-pressed=true]').count(),0)
  await file('Kyoto map').click()
  await panel.getByText(kyoto,{exact:true}).waitFor()
  assert.equal(await view.locator('#local').getAttribute('aria-pressed'),'true')
})
