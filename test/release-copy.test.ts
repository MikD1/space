import { readingFixture } from './view-fixtures.ts'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import test, { type TestContext } from 'node:test'
import type { Page } from 'playwright'
import { rev } from '../server/store.ts'
import { readTranscript } from '../shared/search.ts'
import { fixture } from './fixture.ts'
import { releaseTest } from './release.ts'

const git = (root:string,...args:string[]) => execFileSync('git',['-C',root,'-c','core.hooksPath=/dev/null',
  '-c','core.fsmonitor=false','-c','protocol.allow=never','-c','protocol.file.allow=always',...args],{encoding:'utf8'}).trim()
const tabs = '.space/tabs.json'
const plan = 'Plan.md'
const before = '# Plan\n\nMeeting place pending.\n\nSee [[Guide]].\n'
const saved = before.replace('Meeting place pending.', 'Meet in the courtyard.')
const list = 'Books/Reading List.md'
const image = 'Maps/gate.png'
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2E9sAAAAASUVORK5CYII=', 'base64')

function controls(page:Page) {
  const button = (name:string) => page.getByRole('button',{name,exact:true})
  const tab = (name:string) => page.getByRole('tab',{name,exact:true})
  const file = (name:string) => page.getByRole('complementary',{name:'Files'}).getByRole('button',{name,exact:true})
  const select = (name:string) => (name === 'Search Space' ? page : shelf).getByRole('combobox',{name,exact:true})
  const shelf = page.frameLocator('iframe')
  const chat = page.getByRole('complementary',{name:'Chat'})
  return {button,tab,file,select,shelf,chat}
}

async function checkTabs(page:Page) {
  await controls(page).select('Due date').waitFor()
  assert.deepEqual(await page.getByRole('tab').allTextContents(),['Plan','Tasks','Shelf'])
  assert.equal(await controls(page).tab('Tasks').getAttribute('aria-selected'),'true')
}

async function saveViews(page:Page) {
  const {button,tab,select,shelf} = controls(page)
  async function open(name:string) {
    await button('Search Space').click()
    await button('Views').click()
    await page.getByRole('option',{name,exact:true}).click({modifiers:['Control']})
  }
  async function save(name:string) {
    await button('Save view').click()
    const form = page.getByRole('dialog',{name:'Save view'})
    await form.getByLabel('Name').fill(name)
    await form.getByRole('button',{name:/^Save/}).click()
    await tab(name).waitFor()
  }
  await open('Tasks')
  await select('Source').selectOption('Club')
  await select('Due date').selectOption('Any date')
  await select('Group by').selectOption('Heading')
  await shelf.getByRole('button',{name:'Send invitations',exact:true}).waitFor()
  await save('Events')
  await shelf.getByRole('button',{name:'Return to built-in Tasks'}).click()
  await tab('Tasks').waitFor()
  await open('Reading list')
  await shelf.getByText('2 books').waitFor()
  await shelf.getByLabel('Filter').selectOption('Unread')
  await shelf.getByText('1 book').waitFor()
  await save('Shelf')
  await shelf.getByText('1 book').waitFor()
  await tab('Tasks').click()
  await checkTabs(page)
  await page.reload()
  await checkTabs(page)
}

function decision(root:string) {
  const transcript = '.space/chats/' + readdirSync(join(root,'.space/chats'))[0]
  const conversation = readTranscript(readFileSync(join(root,transcript),'utf8'))
  const reply = conversation.messages.find(m => m.role === 'assistant')!
  const later = 'Bring tea. [Decision](space:chat/' + conversation.id + '/' + reply.id + ')\n'
  return {transcript,reply,later}
}

async function generate(t:TestContext) {
  const env = await releaseTest(t,{
    ...readingFixture().files,
    [plan]:before,
    [list]:'# Reading List\n\n- [ ] Солярис — Станислав Лем\n- [x] Emma — Jane Austen\n',
    [image]:png,
    'Guide.md':'# Guide\n\n## Entrance\n\nMeet in the courtyard.\n\n![Gate](Maps/gate.png)\n',
    'Club/Calendar.md':'# Calendar\n\n## Spring\n\n- [ ] Send invitations\n- [x] Print maps\n'
  },fixture(() => [
    {action:'read',args:{path:'Guide.md'},expect:'courtyard'},
    {action:'document',args:{path:'Venue.pdf',rev:rev(pdf),page:1},expect:'East gate'},
    {action:'patch',args:{base:rev(Buffer.from(before)),
      patch:'*** Begin Patch\n*** Update File: '+plan+'\n@@\n-Meeting place pending.\n+Meet in the courtyard.\n*** End Patch'},
      op:'venue',requested:true,expect:plan},
    {delta:'The rendezvous is in the courtyard. See [the entrance](Guide.md#Entrance) and [the map](Venue.pdf#page=1).'}
  ]))
  const {root,page,read} = env
  const {file,button,chat} = controls(page)
  const printer = await page.context().browser()!.newPage()
  await printer.setContent('<h1>East gate</h1><p>Meet in the courtyard.</p>')
  const pdf:Buffer = await printer.pdf()
  await printer.close()
  env.put('Venue.pdf',pdf)
  env.service.workspace.poll()
  await file('Venue.pdf').waitFor()
  await file('Club').focus()
  await page.keyboard.press('Shift+F10')
  await button('Change icon').click()
  await button('Heart').click()
  await page.locator('.tree .lucide-heart').waitFor()
  await file('Plan').click()
  await page.getByText('Meeting place pending.',{exact:true}).evaluate(el =>
    window.getSelection()!.setBaseAndExtent(el.firstChild!,0,el.firstChild!,el.textContent.length))
  await button('Chat').click()
  await chat.getByText('Meeting place pending.',{exact:true}).waitFor()
  await button('Connect Codex').click()
  await page.getByLabel('Message Codex').fill('Use the guide to update the meeting place in Plan.')
  await button('Send').click()
  await chat.getByRole('article').getByRole('link',{name:'the entrance'}).waitFor()
  await chat.getByRole('region',{name:'Codex changes'}).waitFor()
  await button('Hide Chat').click()
  const {later} = decision(root)
  await button('Edit Markdown').click()
  await page.getByRole('textbox',{name:'Markdown'}).press('Control+End')
  await page.keyboard.insertText(later)
  await page.keyboard.press('Control+s')
  await t.waitFor(() => assert.equal(read(plan),saved + later))
  await saveViews(page)
  await env.stop()
  return env
}

// Transfer only fixtures generated here. Copy ordinary files into a new directory
// and check the whole tree, including Git objects and local tab state.
function transferFixture(source:string,destination:string,expected?:Record<string,string>) {
  const files = new Map<string,string>()
  function copy(path:string) {
    const from = join(source,path), to = join(destination,path)
    const stat = lstatSync(from)
    if (stat.isDirectory()) {
      mkdirSync(to,{mode:0o700})
      for (const name of readdirSync(from)) copy(join(path,name))
    } else {
      assert.ok(stat.isFile() && stat.nlink === 1,'Expected an ordinary fixture file')
      if (expected) assert.ok(Object.hasOwn(expected,path),'Unexpected file in transfer')
      const data = readFileSync(from)
      files.set(path,rev(data))
      writeFileSync(to,data,{flag:'wx',mode:0o600})
    }
  }
  copy('')
  return Object.fromEntries(files)
}

const {SPACE_COPY_EXPORT:output,SPACE_COPY_IMPORT:input} = process.env
const format = 'space-release-copy-v1'
test(output !== undefined ? 'Export a generated Space workspace for a separate portability check' :
  'a relocated copy and a full clone preserve views, citations, complete versions and selective undo offline',async t => {
  assert.ok(input === undefined || output === undefined,'Choose either SPACE_COPY_EXPORT or SPACE_COPY_IMPORT')
  const path = input ?? output
  if (path !== undefined) {
    assert.ok(isAbsolute(path) && resolve(path) === path,'Use a normalized absolute directory path')
    const parent = input === undefined ? dirname(path) : path
    assert.equal(realpathSync(parent),parent,'Use a physical directory without symbolic links')
    if (input) assert.ok(!join(realpathSync(tmpdir()),'/').startsWith(join(input,'/')),
      'Use a temporary directory outside the imported fixture')
  }
  const transfer = mkdtempSync(join(tmpdir(),'space-transfer-'))
  t.after(() => rmSync(transfer,{recursive:true,force:true}))
  let attempts = 0
  const offline = async () => { attempts++; throw Error('Offline') }
  let env:Awaited<ReturnType<typeof releaseTest>>, root:string
  if (input !== undefined) {
    const manifest = join(input,'expected.json')
    const stat = lstatSync(manifest)
    assert.ok(stat.isFile() && stat.nlink === 1,'Expected a generated fixture manifest')
    const expected = JSON.parse(readFileSync(manifest,'utf8'))
    assert.equal(expected.format,format)
    assert.ok(expected.files?.[tabs] && expected.files?.['.git/HEAD'],'Expected a complete Space export')
    root = join(transfer,'Imported')
    assert.deepEqual(transferFixture(join(input,'workspace'),root,expected.files),expected.files)
    assert.equal(git(root,'rev-parse','HEAD'),expected.head)
    env = await releaseTest(t,{},{connect:offline,run:offline})
    await env.stop()
  } else {
    if (output !== undefined) mkdirSync(output,{mode:0o700})
    env = await generate(t)
    root = env.root
  }
  const read = (path:string) => readFileSync(join(root,path),'utf8')
  const {transcript,reply,later} = decision(root)
  const pdf = readFileSync(join(root,'Venue.pdf'))
  assert.equal(read(plan),saved + later)
  const {targets,active} = JSON.parse(read(tabs))
  assert.deepEqual(targets,['file:'+plan,'view:tasks','file:Shelf.view.md'])
  assert.equal(active,1)
  assert.equal(git(root,'ls-files',tabs),'')
  assert.equal(git(root,'status','--porcelain'),'')
  const head = git(root,'rev-parse','HEAD')
  const history = git(root,'rev-list','HEAD')
  const files = [plan,list,image,'Venue.pdf','Guide.md','Club/Calendar.md','Shelf.view.md','Events.view.md',
    '.space/settings.json',transcript,...['view.md','index.html','styles.css','view.js'].map(name => '.space/views/reading/'+name)]
  assert.deepEqual(JSON.parse(read('.space/settings.json')),{icons:{Club:'Heart'}})
  assert.deepEqual(git(root,'ls-files','.space').split('\n'),files.filter(path => path.startsWith('.space/')).sort())
  const original = files.map(path => readFileSync(join(root,path)))
  assert.match(read('Shelf.view.md'),/Books\/Reading List.md[\s\S]*Unread/)
  assert.match(read('Events.view.md'),/"folder":"Club"[\s\S]*Any date[\s\S]*Heading/)

  if (output !== undefined) {
    const files = transferFixture(root,join(output,'workspace'))
    writeFileSync(join(output,'expected.json'),JSON.stringify({format,head,files},null,2)+'\n',{flag:'wx'})
    return
  }
  const copy = join(transfer,'Folder copy'), clone = join(transfer,'Full clone')
  cpSync(root,copy,{recursive:true})
  git(transfer,'clone','-q','--no-local',root,clone)
  // Neither destination can fall back to the old path or fetch missing Git objects.
  renameSync(root,join(transfer,'Original'))
  for (const destination of [copy,clone]) {
    await t.test(destination === copy ? 'Folder copy' : 'Full clone',async () => {
      assert.equal(existsSync(join(destination,tabs)),destination === copy)
      const restored = await env.restart({connect:offline,run:offline},destination)
      const {file,tab,button,select,shelf,chat} = controls(restored)
      await restored.locator('.tree .lucide-heart').waitFor()
      assert.equal(git(destination,'rev-list','HEAD'),history)
      for (const [i,path] of files.entries()) assert.deepEqual(readFileSync(join(destination,path)),original[i],path)
      if (destination === copy) {
        await checkTabs(restored)
        await tab('Shelf').click()
      } else {
        await button('Open note').waitFor()
        assert.equal(await restored.getByRole('tab').count(),0)
        await file('Shelf').click()
      }
      await shelf.getByRole('button',{name:'Select Солярис'}).click()
      await shelf.locator('button[aria-label="Select Солярис"][aria-pressed=true]').waitFor()
      assert.equal(await shelf.getByLabel('Filter').inputValue(),'Unread')
      assert.equal(await shelf.getByRole('button',{name:'Select Emma'}).count(),0)
      await file('Events').click()
      await shelf.getByRole('button',{name:'Send invitations',exact:true}).waitFor()
      assert.equal(await select('Source').inputValue(),'Club')
      assert.equal(await select('Due date').inputValue(),'Any date')
      assert.equal(await select('Group by').inputValue(),'Heading')
      assert.equal(await shelf.getByRole('button',{name:'Print maps',exact:true}).count(),0)
      await (destination === copy ? tab('Plan') : file('Plan')).click()
      await restored.getByRole('link',{name:'Guide'}).click()
      const gate = restored.getByRole('img',{name:'Gate'})
      await gate.evaluate(el => (el as HTMLImageElement).decode())
      assert.equal(await gate.getAttribute('src'),'data:image/png;base64,'+png.toString('base64'))
      await button('Back').click()
      await restored.getByRole('link',{name:'Decision'}).click()
      const selected = chat.locator('article[aria-current=true]')
      await selected.getByRole('link',{name:'the entrance'}).waitFor()
      await selected.getByRole('link',{name:'the map'}).click()
      await restored.locator('.pdfViewer .textLayer').getByText('East gate').waitFor()
      await button('Back').click()
      await restored.getByRole('link',{name:'Decision'}).waitFor()
      assert.equal(await selected.getAttribute('data-message'),reply.id)
      await chat.locator('summary').click()
      await chat.getByText('Meeting place pending.',{exact:true}).waitFor()
      await button('Hide Chat').click()
      await button('Search Space').click()
      await button('Chats').click()
      await select('Search Space').fill('rendezvous')
      await restored.getByRole('group',{name:'Chats'}).getByRole('option').click()
      await selected.locator('mark').filter({hasText:'rendezvous'}).waitFor()
      await button('Connect Codex').waitFor()
      await selected.getByRole('link',{name:'the entrance'}).click()
      await restored.waitForFunction(() => window.getSelection()?.toString() === 'Entrance')
      const card = chat.getByRole('region',{name:'Codex changes'})
      await card.getByRole('button',{name:/Plan\.md/}).click()
      await card.getByRole('button',{name:'Previous version'}).click()
      assert.equal(await card.locator('pre').textContent(),before)
      await card.getByRole('button',{name:'Saved version'}).click()
      assert.equal(await card.locator('pre').textContent(),saved)
      await card.getByRole('button',{name:'Compare with current'}).click()
      await card.getByText(/Previous version → Plan.md/).waitFor()
      assert.equal(await card.locator('pre').textContent(),
        '  # Plan\n  \n− Meeting place pending.\n+ Meet in the courtyard.\n  \n  See [[Guide]].\n+ '+later)
      assert.equal(git(destination,'rev-parse','HEAD'),head)
      await card.getByRole('button',{name:'Undo',exact:true}).click()
      await card.getByRole('button',{name:'Redo',exact:true}).waitFor()
      await button('Back').click()
      await restored.getByRole('article',{name:'Reading mode'}).getByText('Meeting place pending.').waitFor()
      const reopened = await env.restart()
      await reopened.getByRole('link',{name:'Decision'}).click()
      await controls(reopened).chat.getByRole('region',{name:'Codex changes'}).getByRole('button',{name:'Redo'}).waitFor()
      assert.deepEqual(env.service.workspace.store.git(['show','HEAD:Venue.pdf']),pdf)
      await env.stop()
      assert.equal(env.read(plan),before + later)
      assert.equal(git(destination,'rev-parse','HEAD^'),head)
      assert.equal(git(destination,'status','--porcelain'),'')
      for (const [i,path] of files.entries()) if (path !== plan)
        assert.deepEqual(readFileSync(join(destination,path)),original[i],path)
      assert.equal(attempts,0)
    })
  }
  await t.test('A copy missing the shelf implementation retains readable settings and notes',async () => {
    const incomplete = join(transfer,'Incomplete')
    cpSync(join(transfer,'Original'),incomplete,{recursive:true,filter:path => !path.endsWith('.space/views/reading')})
    const page = await env.restart({connect:offline,run:offline},incomplete)
    await checkTabs(page)
    await controls(page).tab('Shelf').click()
    await page.getByRole('alert').filter({hasText:'.space/views/reading/'}).waitFor()
    await page.locator('pre').filter({hasText:'Unread'}).waitFor()
    await controls(page).button('Open '+list).click()
    await page.getByRole('article',{name:'Reading mode'}).getByText(/Солярис/).waitFor()
    await env.stop()
    assert.equal(git(incomplete,'rev-parse','HEAD'),head)
    assert.equal(attempts,0)
  })
})
