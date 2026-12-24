import test from 'node:test'
import assert from 'node:assert/strict'
import { windowTest } from './browser.ts'
import { serializeMetadata } from '../shared/views.ts'
import { rev } from '../server/store.ts'
import type { ViewState } from '../shared/bridge.ts'

const path = 'Plan.md'
const link = '[where **we** stay](Places/Kyoto.md)'
const wiki = '[[Places/Kyoto]]'
const hidden = '[](Places/Kyoto.md)'
const text = '# Plan\n\n🚆 ' + wiki + ' and ' + link + ' on the first day.\n\n' +
  'Long paragraph. '.repeat(500) + wiki + ' again.\n\nHidden ' + hidden + ' link.\n'
const base = rev(Buffer.from(text))
const passage = (label:string) => [text.lastIndexOf(label),text.lastIndexOf(label) + label.length]
const actions = [
  {name:'Formatted',args:{path,base,selection:passage(link)}},
  {name:'Repeated',args:{path,base,selection:passage(wiki)}},
  {name:'Hidden',args:{path,base,selection:passage(hidden)}},
  {name:'Outside',args:{path,base,selection:[0,text.length+1]}},
  {name:'Missing',args:{path:'Gone.md',base,selection:passage(link)}},
  {name:'Stale',args:{path,base:'outdated',selection:passage(link)}},
  {name:'Ordinary',args:{path}}
].map(item => ({...item,description:item.name,action:'open'}))
const files = {
  [path]:text,'Places/Kyoto.md':'# Kyoto',
  '.space/views/guard/api.md':serializeMetadata({name:'Guard',implementation:'guard',settings:{}}),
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
  const {page,button,file,service,put} = await windowTest(t,{...files,[path]:initial})
  let id = ''
  page.on('request',req => { if (req.url().endsWith('/api')) id = req.postDataJSON().window })
  await file('Plan').click()
  await page.getByRole('article',{name:'Reading mode'}).waitFor()
  await button('Search Space').click()
  await button('Views').click()
  await page.getByRole('option',{name:'Guard',exact:true}).click()
  const view = page.frameLocator('iframe[title="Custom view"]')
  const click = (name:string) => view.getByRole('button',{name,exact:true}).click()
  await view.getByText('Formatted').waitFor()
  return {page,button,service,put,id,view,click}
}

test('published open actions reveal the selected occurrence in reading mode for a user and Codex',async t => {
  const {page,button,service,id,view,click} = await setup(t)
  await click('Formatted')
  await page.waitForFunction(() => window.getSelection()?.toString() === 'where we stay')
  await page.getByRole('article',{name:'Reading mode'}).waitFor()
  await button('Back').click()
  await view.getByText('Repeated').waitFor()
  const release = service.activateAttempt('job','1',id)
  t.after(release)
  const invoke = async (name:string) => {
    const {revision,custom} = await t.waitFor(async () => {
      const state = await service.execute(id,'inspect',{}) as {revision:number,custom:ViewState & {instance:string}}
      assert.ok(state.custom?.actions.length)
      return state
    })
    const {args} = custom.actions.find(a => a.name === name)!
    return service.execute(id,'invokeView',{revision,instance:custom.instance,name,args},name,'job','1')
  }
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
