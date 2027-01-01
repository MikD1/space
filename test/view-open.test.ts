import test from 'node:test'
import assert from 'node:assert/strict'
import { windowTest } from './browser.ts'
import { serializeMetadata } from '../shared/views.ts'
import { rev } from '../server/store.ts'
import { viewOperation, type ViewState } from '../shared/bridge.ts'

const path = 'Plan.md'
const link = '[where **we** stay](Places/Kyoto.md)'
const wiki = '[[Places/Kyoto]]'
const hidden = '[](Places/Kyoto.md)'
const text = '# Plan\n\n🚆 ' + wiki + ' and ' + link + ' on the first day.\n\n' +
  'Long paragraph. '.repeat(500) + wiki + ' again.\n\nHidden ' + hidden + ' link.\n'
const base = rev(Buffer.from(text))
const passage = (label:string) => [text.lastIndexOf(label),text.lastIndexOf(label) + label.length]
const photo = '.space/attachments/2026-01/Trip #1.png'
const report = 'Report.pdf'
const readme = 'Trips/Incoming/README'
const actions = [
  {name:'Formatted',args:{path,base,selection:passage(link)}},
  {name:'Repeated',args:{path,base,selection:passage(wiki)}},
  {name:'Hidden',args:{path,base,selection:passage(hidden)}},
  {name:'Outside',args:{path,base,selection:[0,text.length+1]}},
  {name:'Missing',args:{path:'Gone.md',base,selection:passage(link)}},
  {name:'Stale',args:{path,base:'outdated',selection:passage(link)}},
  {name:'Ordinary',args:{path}},
  {name:'Photo',args:{path:photo}},
  {name:'Report',args:{path:report}},
  {name:'Instructions',args:{path:readme}},
  {name:'Archive',args:{path:'Trips/archive.bin'}},
  {name:'Missing attachment',args:{path:'Trips/gone.jpg'}}
].map(item => ({...item,description:item.name,action:'open'}))
const files = {
  [path]:text,'Places/Kyoto.md':'# Kyoto',
  '.space/views/guard/view.md':serializeMetadata({name:'Guard',implementation:'guard',settings:{}}),
  '.space/views/guard/index.html':'<main></main><output></output>',
  '.space/views/guard/styles.css':'',
  '.space/views/guard/view.js':`
    const actions = ${JSON.stringify(actions)}
    Space.publish({actions}).then(() => {
      for (const action of actions) {
        const button = document.createElement('button')
        button.textContent = action.name
        button.onclick = event => Space.invoke(event,action.name).catch(error => {
          document.querySelector('output').textContent = error.message
        })
        document.querySelector('main').append(button)
      }
    })`
}

async function setup(t:test.TestContext,initial=text) {
  const {page,button,file,tab,service,put,browser} = await windowTest(t,{...files,[path]:initial})
  let id = ''
  page.on('request',req => { if (req.url().endsWith('/api')) id = req.postDataJSON().window })
  await file('Plan').click()
  await page.getByRole('article',{name:'Reading mode'}).waitFor()
  await button('Search Space').click()
  await button('Views').click()
  await page.getByRole('option',{name:'Guard',exact:true}).click()
  const view = page.frameLocator('iframe')
  const click = (name:string) => view.getByRole('button',{name,exact:true}).click()
  await view.getByText('Formatted').waitFor()
  const invoke = async (name:string, replacement?:Record<string,unknown>) => {
    const {revision,custom} = await t.waitFor(async () => {
      const state = await service.execute(id,'inspect',{}) as {revision:number,custom:ViewState & {instance:string}}
      assert.ok(state.custom?.actions.length)
      return state
    })
    const {args} = custom.actions.find(a => a.name === name)!
    return service.execute(id,'invokeView',{revision,instance:custom.instance,name,args:replacement ?? args},name,'job','1')
  }
  return {page,button,file,tab,service,put,browser,id,view,click,invoke}
}

test('published open actions reveal the selected occurrence in reading mode for a user and Codex',async t => {
  const {page,button,service,id,view,click,invoke} = await setup(t)
  await click('Formatted')
  await page.waitForFunction(() => window.getSelection()?.toString() === 'where we stay')
  await page.getByRole('article',{name:'Reading mode'}).waitFor()
  await button('Back').click()
  await view.getByText('Repeated').waitFor()
  const release = service.activateAttempt('job','1',id)
  t.after(release)
  await assert.rejects(invoke('Stale'),/note changed/i)
  await invoke('Repeated')
  await page.waitForFunction(() => window.getSelection()?.toString() === 'Kyoto')
  const occurrence = page.getByRole('article',{name:'Reading mode'}).getByText('Kyoto',{exact:true}).last()
  assert.ok(await occurrence.evaluate(node => window.getSelection()?.containsNode(node,true)))
  assert.ok(await occurrence.evaluate(node => node.getBoundingClientRect().bottom <= innerHeight))
  await button('Back').click()
  await click('Hidden')
  await page.getByRole('textbox',{name:'Markdown'}).waitFor()
  await page.waitForFunction(label => window.getSelection()?.toString() === label,hidden)
  assert.equal(service.workspace.history.rows().length,0)
})

test('attachment bindings accept only literal workspace targets and no navigation options', () => {
  const open = (args:Record<string,unknown>) => viewOperation({name:'file',description:'Open',action:'open',args})
  for (const path of ['Photo.jpg',photo,readme,'Data/June 2026 #1.JSON','archive.zip']) {
    assert.deepEqual(open({path}),{action:'open',args:{path}})
    for (const extra of [{base:'rev'},{selection:[0,1]},{newTab:true},{page:1}])
      assert.throws(() => open({path,...extra}))
  }
  for (const path of ['Incoming/photo.jpg','.space/attachments-old/photo.png','.space/attachments/Private.md',
    '.space/attachments/../settings.json','.space/chats/file.json','.SPACE/Settings.json','Trip.view.md',
    'Trips/.Git/HEAD','../Outside','/private.png','Trips//file','Trips\\file','https://example.invalid/a.png'])
    assert.throws(() => open({path}),path)
})

test('attachment actions use host previews, preserve Back and support exact Codex opens',async t => {
  const {page,button,file,tab,service,put,browser,id,view,click,invoke} = await setup(t)
  const printer = await browser.newPage()
  await printer.setContent('<p>Trip plan</p>')
  put(report,await printer.pdf())
  await printer.close()
  put(photo,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'))
  put(readme,'Personal instructions')
  put('Trips/archive.bin',Buffer.from([0,1,2]))
  service.workspace.poll()
  await file(report).waitFor()
  const history = service.workspace.history.rows()
  await assert.rejects(view.locator('main').evaluate((_,args) => {
    const {Space} = window as typeof window & {Space:{query(name:string,args:object):Promise<unknown>}}
    return Space.query('preview',args)
  },{path:readme,base:service.workspace.store.revision(readme)}),/Unsupported view query/)
  await click('Missing attachment')
  await view.getByText(/File unavailable/).waitFor()
  await click('Report')
  await page.locator('.pdfViewer [data-page-number="1"] canvas').waitFor()
  await button('Back').click()
  await click('Archive')
  await page.getByText('BIN file · 3 bytes').waitFor()
  await button('Back').click()
  await view.getByRole('button',{name:'Photo'}).click({modifiers:['Control']})
  await page.getByRole('img',{name:'Trip #1.png'}).waitFor()
  await tab('Guard').click()
  await view.getByText('Instructions').waitFor()
  t.after(service.activateAttempt('job','1',id))
  await assert.rejects(invoke('Instructions',{path:report}),/changed view action/)
  const result = await invoke('Instructions')
  await page.getByText('Personal instructions').waitFor()
  assert.doesNotMatch(JSON.stringify(result),/Personal instructions/)
  await button('Back').click()
  await view.getByText('Instructions').waitFor()
  assert.deepEqual(service.workspace.history.rows(),history)
})

test('guarded opens reject missing files, bad ranges and changed disk content before leaving the view',async t => {
  const {page,view,click,put} = await setup(t)
  await click('Missing')
  await view.getByText(/File unavailable/).waitFor()
  await click('Outside')
  await view.getByText(/outside the note/).waitFor()
  put(path,'# Updated')
  await click('Formatted')
  await view.getByText(/note changed/).waitFor()
  await click('Ordinary')
  await page.getByRole('article',{name:'Reading mode'}).waitFor()
})

test('guarded opens check the cached buffer even when the file on disk matches',async t => {
  const {page,view,click,put,service} = await setup(t,'# Previously open text')
  await page.route('**/api',route => {
    const {action,args} = route.request().postDataJSON()
    if (action === 'read' && args.path === path) put(path,text)
    return route.fallback()
  })
  await click('Repeated')
  await view.getByText(/note changed/).waitFor()
  assert.equal(service.workspace.store.revision(path),base)
})
