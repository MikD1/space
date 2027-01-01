import test from 'node:test'
import assert from 'node:assert/strict'
import { linkSync, rmSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { serializeCustom, serializeMetadata } from '../shared/views.ts'
import { viewOperation, viewState } from '../shared/bridge.ts'
import { windowTest } from './browser.ts'

const path = 'Invoices/May.pdf'
const privateFiles = ['Incoming/Scan.pdf','.space/attachments/shared.png','.space/skills/personal/SKILL.md',
  '.space/Sources/user.txt','.space/instructions.md','.git/HEAD','Folder/.git/index','Report.view.md',
  '/scratch/out.pdf','../secret','https://example.invalid/May.pdf','file:/secret','C:/secret']
const name = 'Invoices', implementation = 'invoices'
function fixture(js:string) {
  const view = {name,implementation,settings:{}}
  return {
    'Report.view.md':serializeCustom({...view,name:'Report'}),
    '.space/views/invoices/view.md':serializeMetadata(view),
    '.space/views/invoices/index.html':'<main></main><output></output>',
    '.space/views/invoices/styles.css':'',
    '.space/views/invoices/view.js':js
  }
}

test('published file operations require ordinary paths on both sides', () => {
  const rev = 'a'.repeat(64)
  for (const hidden of privateFiles) {
    for (const args of [{path,from:{path:hidden,rev}},{path:hidden,from:{path,rev}}]) {
      assert.throws(() => viewOperation({name,description:name,action:'create',args}),hidden)
      assert.throws(() => viewOperation({name,description:name,action:'replace',args:{...args,rev}}),hidden)
    }
    for (const args of [{path,to:hidden,rev},{path:hidden,to:path,rev}])
      assert.throws(() => viewOperation({name,description:name,action:'move',args}),hidden)
    assert.throws(() => viewOperation({name,description:name,action:'delete',args:{path:hidden,rev}}),hidden)
  }
  assert.throws(() => viewOperation({name,description:name,action:'move',args:{path,to:'June.pdf',rev:'dir'}}))
  assert.throws(() => viewOperation({name,description:name,action:'delete',args:{path,rev:'dir'}}))
  assert.throws(() => viewOperation({name,description:name,action:'create',
    args:{path,from:{path:'/scratch/result',rev},inputs:[]}}))
})

test('the published action and other view state share one UTF-8 byte budget', () => {
  const text = '文'.repeat(200000)
  const args = {path,from:{text}}
  const state = {settings:{},selection:null,filters:null,actions:[{name,description:name,action:'create',args}]}
  assert.deepEqual(viewState.parse(state),state)
  assert.throws(() => viewState.parse({...state,selection:text}),/1 MiB.*reference/)
})

test('a restored view can read a PDF and copy it by reference while private sources remain inaccessible', async t => {
  const to = 'Copy.unknown'
  const {page,service,root,put,file,browser} = await windowTest(t,{
    ...fixture(`
      const statusNode = document.querySelector('output')
      async function start() {
        const {ref,bytes} = await Space.files.read({path:'${path}',as:'bytes'})
        const extra = await Space.files.read({path:'Reports/Incoming/May.xyz',as:'bytes'})
        const {items,errors} = await Space.files.list({limit:1})
        const paths = items.map(i => i.path)
        const rejected = async (action,args) => {
          try { await Space.query(action,args) }
          catch { return }
          throw Error('Unexpected access to '+JSON.stringify(args))
        }
        await rejected('files',{inventory:true})
        for (const path of ['Incoming','.space/attachments','/scratch/','../secret']) await rejected('files',{folder:path})
        for (const path of ${JSON.stringify([...privateFiles,'Link.pdf','Hard.pdf'])}) {
          await rejected('read',{path,as:'bytes'})
          await rejected('stat',{path})
        }
        if (errors.length || paths.join(',') !== '${path},Reports/Incoming/May.xyz')
          throw Error('Unexpected listing '+JSON.stringify({paths,errors}))
        const action = Space.files.create('copy','Keep the invoice',{path:'${to}',from:ref})
        try {
          await Space.publish({actions:[Space.files.create('large','Large',{path:'Large',from:{text:'文'.repeat(400000)}})]})
          throw Error('Unexpected publication')
        } catch (error) {
          if (!/1 MiB.*reference/.test(error.message)) throw error
        }
        await Space.publish({actions:[action]})
        document.querySelector('main').append(Space.ui.button('Copy',event =>
          Space.invoke(event,'copy').then(({change,rev}) => {
            statusNode.textContent = change.action+' '+(rev === ref.rev)
          }).catch(error => statusNode.textContent = error.message)))
        statusNode.textContent = new TextDecoder().decode(bytes.slice(0,4))+' '+extra.bytes.length+' '+extra.bytes.at(-1)
      }
      start().catch(error => statusNode.textContent = error.message)`),
    'Reports/Incoming/May.xyz':Buffer.alloc(270000,255),
    'Incoming/Scan.pdf':'temporary','.space/attachments/shared.png':'shared',
    '.space/skills/personal/SKILL.md':'# Personal','.space/instructions.md':'# Guide','.space/Sources/user.txt':'source'
  })
  const printer = await browser.newPage()
  await printer.setContent('<p>May invoice</p>')
  const pdf = await printer.pdf()
  await printer.close()
  put(path,pdf)
  symlinkSync(join(root,path),join(root,'Link.pdf'))
  linkSync(join(root,'Incoming/Scan.pdf'),join(root,'Hard.pdf'))
  service.workspace.poll()
  const baseline = service.workspace.history.rows()
  const frame = page.frameLocator('iframe')
  await file('Report').click()
  for (let i=0;i<2;i++) {
    if (i) await page.reload()
    await frame.locator('output:not(:empty)').waitFor()
    assert.equal(await frame.locator('output').innerText(),'%PDF 270000 255')
    assert.deepEqual(service.workspace.history.rows(),baseline)
  }
  await frame.getByRole('button',{name:'Copy'}).click()
  await frame.getByText('create true').waitFor()
  assert.deepEqual(service.workspace.store.read(to),pdf)
  assert.deepEqual(service.workspace.store.read(path),pdf)
  assert.equal(service.workspace.history.rows().length,baseline.length+1)
})

test('an exact replacement preserves the path and a stale deletion cannot target a directory', async t => {
  const target = 'Bill.md'
  const {page,service,root,put,read,file} = await windowTest(t,{
    [target]:'# Bill',
    ...fixture(`
      const {files,ui} = Space
      const report = error => document.querySelector('output').textContent = error.message
      const controls = ui.controls(report)
      files.stat({path:'${target}'}).then(async ({ref}) => {
        const update = files.replace('replace','Replace bill',{...ref,from:{text:'# May'}})
        const remove = files.delete('delete','Delete bill',ref)
        const buttons = [update,remove].map(action => ui.button(action.description,controls.bind(action)))
        await controls.publish()
        document.querySelector('main').append(...buttons)
      }).catch(report)`)
  })
  await file('Report').click()
  const frame = page.frameLocator('iframe')
  const replace = frame.getByRole('button',{name:'Replace bill'})
  await replace.click()
  await t.waitFor(() => assert.equal(read(target),'# May'))
  await replace.click()
  await frame.getByText(/stale|changed/i).waitFor()
  assert.equal(service.workspace.history.rows().length,1)
  rmSync(join(root,target))
  put(target+'/Child.md','Safe')
  await frame.locator('output').evaluate(node => node.textContent = '')
  await frame.getByRole('button',{name:'Delete bill'}).click()
  await frame.locator('output:not(:empty)').waitFor()
  assert.equal(await page.getByRole('dialog').count(),0)
  assert.equal(read(target+'/Child.md'),'Safe')
})
