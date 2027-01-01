import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, rmSync, utimesSync } from 'node:fs'
import { join } from 'node:path'
import { serializeCustom, serializeMetadata } from '../shared/views.ts'
import type { Row } from '../shared/model.ts'
import { windowTest } from './browser.ts'

const photo = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
const red = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC','base64')
const folder = 'Travel/Italy'

function gallery() {
  const view = {name:'Italy',implementation:'album',settings:{folder},icon:'layout-grid'}
  const recipe = (file:string) => readFileSync(new URL('../sdk/recipes/gallery/'+file,import.meta.url),'utf8')
  return {
    'Italy.view.md':serializeCustom(view),
    '.space/views/album/view.md':serializeMetadata(view),
    '.space/views/album/index.html':recipe('index.html'),
    '.space/views/album/styles.css':recipe('styles.css'),
    '.space/views/album/view.js':recipe('view.js')
  }
}

test('the gallery recipe loads one page of covers and returns to the chosen photo', async t => {
  const last = 'Rome/00.png'
  const {file,page,service,button,root} = await windowTest(t,{
    ...gallery(),[folder+'/map.pdf']:'Document',[folder+'/'+last]:photo,
    ...Object.fromEntries(Array.from({length:8},(_,i) => [folder+'/0'+i+'.png',photo]))
  })
  const reads:string[] = []
  page.on('request',req => {
    if (!req.url().endsWith('/api')) return
    const {action,args} = req.postDataJSON()
    if (action === 'attachment') reads.push(args.path)
  })
  await file('Italy').click()
  const frame = page.frameLocator('iframe')
  await frame.getByText('9 photos').waitFor()
  await frame.locator('img').nth(7).waitFor()
  assert.deepEqual(reads.sort(),Array.from({length:8},(_,i) => folder+'/0'+i+'.png'))
  await frame.getByRole('button',{name:'Next'}).press('Enter')
  const photoButton = frame.getByRole('button',{name:'Open '+last})
  await photoButton.locator('img').waitFor()
  assert.equal(reads.at(-1),folder+'/'+last)
  assert.equal(await frame.locator('img').count(),1)
  await photoButton.press('Enter')
  await page.getByRole('main').getByRole('img',{name:'00.png'}).waitFor()
  await button('Back').click()
  await frame.getByText('2 of 2').waitFor()
  assert.equal(await photoButton.getAttribute('aria-current'),'true')
  assert.equal(service.workspace.history.rows().length,0)
  rmSync(join(root,folder,last))
  service.workspace.poll()
  await frame.getByText('8 photos').waitFor()
  assert.equal(await frame.getByRole('navigation').count(),0)
  await frame.getByRole('button',{name:'Open 00.png'}).waitFor()
  await page.setViewportSize({width:320,height:680})
  assert.ok(await frame.locator('html').evaluate(el => el.scrollWidth === el.clientWidth))
})

test('the gallery follows its source through missing, empty, changed, moved and restored files', async t => {
  const {file,page,service,put,read,root} = await windowTest(t,gallery())
  const {workspace} = service
  await file('Italy').click()
  const frame = page.frameLocator('iframe')
  await frame.getByRole('alert').filter({hasText:/folder/i}).waitFor()
  put(folder+'/Archive.zip','not a photo')
  workspace.poll()
  await frame.getByText('No photos in this folder.').waitFor()
  const path = folder+'/A #1.PNG'
  put(path,photo)
  put(folder+'/broken.jpg','not an image')
  workspace.poll()
  await frame.getByText('2 photos').waitFor()
  const reason = 'Cover unavailable: '+folder+'/broken.jpg'
  const broken = frame.getByRole('button',{name:'Open broken.jpg'})
  await broken.getByText(reason).waitFor()
  assert.equal(await broken.evaluate(button => document.getElementById(button.getAttribute('aria-describedby')!)?.textContent),reason)
  const image = frame.getByRole('button',{name:'Open A #1.PNG'}).locator('img')
  await image.waitFor()
  await frame.getByRole('button',{name:'Open A #1.PNG'}).focus()
  put(path,red)
  workspace.poll()
  await t.waitFor(async () => assert.equal(await image.getAttribute('src'),'data:image/png;base64,'+red.toString('base64')))
  assert.ok(await image.evaluate(el => document.activeElement === el.closest('button')))
  const move = (path:string,to:string) => workspace.execute('move',{path,to,base:workspace.store.revision(path)},
    'move-'+to,{window:'test'}) as {change:Row}
  const {change} = move(path,'Outside.PNG')
  await frame.getByText('1 photo',{exact:true}).waitFor()
  workspace.execute('undo',{id:change.id},'undo',{window:'test'})
  await image.waitFor()
  workspace.execute('redo',{id:change.id},'redo',{window:'test'})
  await frame.getByText('1 photo',{exact:true}).waitFor()
  move(folder,'Album')
  await frame.getByText('Album',{exact:true}).waitFor()
  assert.ok(read('Italy.view.md').includes('"folder":"Album"'))
  assert.ok(read('.space/views/album/view.md').includes('"folder":"Album"'))
  rmSync(join(root,'Album'),{recursive:true})
  workspace.poll()
  await frame.getByRole('alert').filter({hasText:/folder/i}).waitFor()
  assert.equal(await frame.locator('section button').count(),0)
  put('Album/New.png',photo)
  workspace.poll()
  await frame.getByRole('button',{name:'Open New.png'}).locator('img').waitFor()
})

test('direct file watches follow metadata changes, skip nested updates and reuse unchanged images', async t => {
  const path = folder+'/Photo.png'
  const {file,page,service,root,put} = await windowTest(t,{
    ...gallery(),[path]:photo,[folder+'/Notes/Plan.md']:'Nested',
    '.space/views/album/view.js':`
      const folder = Space.settings.folder
      const summary = document.querySelector('[role=status]')
      const direct = {folder, recursive:false}
      Space.files.list({folder}).then(({items}) => {
        document.querySelector('h1').textContent = items.map(f => f.name).sort().join(',')
      })
      let renders = 0
      Space.watch({
        load: data => data.files.list(direct),
        render({items}) {
          const image = items.find(item => item.type === 'image')
          summary.textContent = [++renders,items.length, image.mtimeMs].join(' ')
          document.querySelector('section').replaceChildren(Space.ui.cover(image.path,image.name))
        }
      })
      Space.watch({
        load: data => data.query('files',{folder}),
        render({items}) { document.querySelector('#folder').textContent = items.length + ' files' }
      })`
  })
  const reads:string[] = []
  page.on('request',req => {
    if (!req.url().endsWith('/api')) return
    const {action,args} = req.postDataJSON()
    if (action === 'files') reads.push(args.recursive === false ? 'direct' : 'recursive')
    if (action === 'attachment') reads.push(args.path)
  })
  await file('Italy').click()
  const frame = page.frameLocator('iframe')
  await frame.getByText('Photo.png,Plan.md').waitFor()
  await frame.getByText('2 files').waitFor()
  await frame.getByRole('img').waitFor()
  reads.length = 0
  put(folder+'/Notes/Another.txt','New')
  put(folder+'2/Other.jpg',photo)
  service.workspace.poll()
  await frame.getByText('3 files').waitFor()
  assert.deepEqual(reads.splice(0),['recursive'])
  const time = new Date('2024-12-10T00:00:00Z')
  utimesSync(join(root,path),time,time)
  service.workspace.poll()
  await frame.getByText('2 1 '+time.getTime(),{exact:true}).waitFor()
  await t.waitFor(() => assert.deepEqual(reads.slice().sort(),['direct','recursive']))
  assert.equal(service.workspace.history.rows().some(row => row.paths.includes(path)),false)
})
