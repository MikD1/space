import test from 'node:test'
import assert from 'node:assert/strict'
import { windowTest } from './browser.ts'
import { serializeCustom, serializeMetadata } from '../shared/views.ts'

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const note = '# Reading list\n\n![Cover](cover.png)\n'
const shelf = {name:'Shelf',implementation:'shelf',settings:{source:'Books.md',filter:'Unread'}}
const files = (html:string,js:string) => ({
  'Books.md':note,
  'cover.png':Buffer.from(png,'base64'),
  'unreferenced.png':Buffer.from(png,'base64'),
  '.space/private.png':Buffer.from(png,'base64'),
  'Shelf.view.md':serializeCustom(shelf),
  '.space/views/shelf/view.md':serializeMetadata(shelf),
  '.space/views/shelf/styles.css':'.ready { color: rgb(10 20 30) }',
  '.space/views/shelf/index.html':html,
  '.space/views/shelf/view.js':js
})

test('custom code opens, restores and reads offline without access to the application or write channel', async t => {
  const script = `
    const statusNode = document.querySelector('output')
    const failures = []
    const blocked = async (label,call) => {
      try { await call(); failures.push(label) } catch {}
    }
    async function run() {
      if (origin !== 'null' || Space.settings.filter !== 'Unread' || !Space.theme.ink) failures.push('initial state')
      await blocked('parent', () => parent.document.title)
      await blocked('session', () => localStorage.length)
      await blocked('fetch', () => fetch('/api/session',{method:'POST'}))
      await blocked('network', () => fetch('https://example.invalid/data'))
      if (window.RTCPeerConnection) failures.push('peer connection')
      const image = new Image()
      image.src = 'https://example.invalid/cover.png'
      await blocked('images', () => image.decode())
      const original = Object.getOwnPropertyDescriptor(MessageEvent.prototype,'data').get
      Object.defineProperty(MessageEvent.prototype,'data',{get(){
        if (this.target instanceof MessagePort) failures.push('leaked port')
        return original.call(this)
      }})
      MessagePort.prototype.postMessage = function(){ failures.push('intercepted port') }
      parent.postMessage({type:'invoke',id:1,name:'overwrite',publication:1},'*')
      const source = await Space.files.read({path:Space.settings.source})
      const imageData = await Space.query('attachment',{path:'unreferenced.png'})
      if (imageData.base64 !== '${png}') failures.push('attachment')
      const args = {...source.ref,from:{text:'Changed'}}
      for (const [action,input] of [
        ['attachment',{path:'.space/private.png'}], ['attachment',{path:source.ref.path}], ['csvLinks',{}],
        ['read',{path:'.space/views/shelf/view.md'}], ['read',{path:'Shelf.view.md'}],
        ['read',{path:'Incoming/cover.png',as:'bytes'}], ['stat',{path:'/scratch/cover.png'}], ['snapshot',{}], ['inspect',{}],
        ['replace',args], ['confirm',{token:'forged'}], ['startAssignment',{}]
      ]) await blocked(action, () => Space.query(action,input))
      const binding = {name:'overwrite',description:'Replace reading list',action:'replace',args}
      await blocked('forged action', () => Space.publish({actions:[{...binding,action:'startAssignment'}]}))
      await Space.publish({actions:[binding]})
      await blocked('forged input', () => Space.invoke({isTrusted:true,eventPhase:1},'overwrite'))
      await blocked('assignment', () => Space.invoke({assignment:'fake',attempt:1},'overwrite'))
      const button = document.querySelector('button')
      let click
      button.onclick = event => click = blocked('click', () => Space.invoke(event,'overwrite'))
      button.click()
      await click
      await new Promise(resolve => setTimeout(resolve,10))
      await blocked('timer', () => Space.invoke(new MouseEvent('click'),'overwrite'))
      await Space.query('read',{path:source.ref.path})
      statusNode.textContent = failures.join(', ') || 'Ready'
    }
    run().catch(error => statusNode.textContent = String(error))
  `
  const {page,file,read,service} = await windowTest(t,files('<button>Replace</button><output class="ready"></output>',script))
  const frame = page.frameLocator('iframe')
  const verify = async () => {
    await frame.locator('output:not(:empty)').waitFor()
    assert.equal(await frame.locator('output').innerText(),'Ready')
    assert.equal(await frame.locator('output').evaluate(element => getComputedStyle(element).color),'rgb(10, 20, 30)')
    assert.equal(await page.locator('iframe').getAttribute('sandbox'),'allow-scripts')
    assert.equal(read('Books.md'),note)
    assert.equal(service.workspace.history.rows().length,0)
  }
  await file('Shelf').click()
  await verify()
  await page.reload()
  await verify()
  await file('Books').click()
  await page.locator('iframe').waitFor({state:'detached'})
  await file('Shelf').click()
  await verify()
})

test('each trusted click, key or completed drag invokes one exact operation and deletion waits for Space', async t => {
  const html = `
    <label><span>Mark read</span><input type="checkbox"></label>
    <button id="key">Keyboard</button>
    <button id="late">Delayed</button>
    <button id="rebind">Rebind</button>
    <button draggable="true" id="drag">Move</button>
    <button id="drop">Drop here</button>
    <button id="remove">Remove</button>
    <div id="log"></div>
  `
  const js = `
    const log = line => {
      const row = document.createElement('p')
      row.textContent = line
      document.querySelector('#log').append(row)
    }
    async function start() {
      const note = await Space.files.read({path:'Books.md'})
      const actions = ['mouse','key','drag','extra'].map(name => ({
        name,description:name,action:'create',args:{path:name+'.md',from:{text:name}}
      }))
      actions.push({name:'delete',description:'Remove',action:'delete',args:note.ref})
      await Space.publish({actions})
      actions[0].args.from.text = 'mutated after publish'
      const invoke = (event,name) => Space.invoke(event,name).then(({change:row}) => {
        log(row.id && row.action ? 'committed '+name : 'wrong result')
      },error => log('denied '+name))
      let clicks = 0
      document.querySelector('label').onclick = event => {
        invoke(event,clicks++ ? 'extra' : 'mouse')
        invoke(event,'extra')
      }
      document.querySelector('#key').onkeydown = event => invoke(event,'key')
      document.querySelector('#key').onclick = event => invoke(event,'extra')
      Object.defineProperty(Event.prototype,'eventPhase',{get(){return 1}})
      document.querySelector('#late').onclick = event => setTimeout(() => invoke(event,'extra'),5)
      document.querySelector('#rebind').onclick = async event => {
        const changed = Space.publish({actions:[{...actions[3],name:'key'}]})
        await invoke(event,'key')
        await changed
        await Space.publish({actions})
        log('Restored')
      }
      document.querySelector('#drag').ondragstart = event => event.dataTransfer.setData('text/plain','drag')
      document.querySelector('#drop').ondragover = event => event.preventDefault()
      document.querySelector('#drop').ondrop = event => {event.preventDefault(); invoke(event,'drag')}
      document.querySelector('#remove').onclick = event => invoke(event,'delete')
      Space.subscribe(() => {
        if (window.event?.target instanceof MessagePort) log('leaked port')
        Space.invoke(new MouseEvent('click'),'extra').then(() => log('passive edit'),() => log('refresh blocked'))
      })
      log('Ready')
    }
    start().catch(error => log(error.message))
  `
  const {page,file,service,button,read} = await windowTest(t,files(html,js))
  const frame = page.frameLocator('iframe')
  const wait = (text:string) => frame.getByText(text,{exact:true}).first().waitFor()
  const history = () => service.workspace.history.rows()
  await file('Shelf').click()
  await wait('Ready')
  await frame.locator('#late').click()
  await wait('denied extra')
  assert.equal(history().length,0)
  await frame.locator('span').click()
  await wait('committed mouse')
  await wait('refresh blocked')
  assert.equal(read('mouse.md'),'mouse')
  await frame.locator('#key').press('Enter')
  await wait('committed key')
  await frame.locator('#rebind').click()
  await wait('denied key')
  await wait('Restored')
  await frame.locator('#drag').dragTo(frame.locator('#drop'))
  await wait('committed drag')
  await frame.locator('#remove').click()
  await button('Delete').waitFor()
  assert.equal(history().length,3)
  assert.equal(read('Books.md'),note)
  await button('Cancel').click()
  await wait('denied delete')
  assert.equal(history().length,3)
  await frame.locator('#remove').click()
  await button('Delete').click()
  await wait('committed delete')
  assert.equal(history().length,4)
  assert.equal(service.workspace.store.read('Books.md'),null)
  assert.equal(service.workspace.store.read('extra.md'),null)
  assert.equal(await frame.getByText('leaked port').count(),0)
  await button('Undo').click()
  await file('Books').waitFor()
  assert.equal(read('Books.md'),note)
})

test('navigation revokes a real input still queued behind the pending note read', async t => {
  const {file,page,service} = await windowTest(t,files('<button disabled>Write</button>',`
    const button = document.querySelector('button')
    Space.publish({actions:[{name:'write',action:'create',description:'Save',args:{
      path:'stale.md',from:{text:'From a closed view'}
    }}]}).then(() => button.disabled = false)
    button.onclick = async event => {
      Space.invoke(event,'write').catch(() => {})
      // A round trip on the same channel proves the host received the input.
      await Space.query('sources')
      button.textContent = 'Queued'
    }
  `))
  const frame = page.frameLocator('iframe')
  await file('Shelf').click()
  await frame.locator('button:enabled').waitFor()
  const gate = Promise.withResolvers<void>()
  await page.route('**/api', async route => {
    const {action,args} = route.request().postDataJSON()
    if (action === 'read' && args.path === 'Books.md') await gate.promise
    await route.fallback()
  })
  const reading = page.waitForRequest(request =>
    request.url().endsWith('/api') && request.postDataJSON().action === 'read')
  try {
    await file('Books').click()
    await reading
    await frame.getByRole('button',{name:'Write'}).click()
    await frame.getByText('Queued').waitFor()
  } finally { gate.resolve() }
  await page.locator('iframe').waitFor({state:'detached'})
  await file('Shelf').click()
  await frame.locator('button:enabled').waitFor()
  assert.equal(service.workspace.store.read('stale.md'),null)
  assert.equal(service.workspace.history.rows().length,0)
})
