import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { ChatMessage, Context } from '../shared/agent.ts'
import { windowTest } from './browser.ts'
import { connectFixture } from './fixture.ts'

test('a narrow start page offers note actions and supports writing without Codex', async t => {
  let connections = 0
  const {root,page,button,read,service} = await windowTest(t,{},{viewport:{width:375,height:660}},{
    async connect() { connections++; throw Error('Codex unavailable.') },
    async run() { assert.fail() }
  })
  await page.getByRole('heading',{name:basename(root)}).waitFor()
  assert.ok(await button('New note').isEnabled())
  assert.ok(await button('Open note').isDisabled())
  assert.equal(await button('Set up with Codex').count(),0)
  await button('Chat').click()
  await page.getByText(/model receives.*workspace instructions, skill summaries/).waitFor()
  assert.equal(connections,0)
  await button('Chat history').click()
  await page.getByText('No conversations yet').waitFor()
  await button('Back to chat').click()
  await button('Connect Codex').click()
  await page.getByText('Codex unavailable.').waitFor()
  await page.keyboard.press('Escape')
  assert.equal(service.workspace.history.rows().length,0)
  await button('New note').click()
  const name = page.getByLabel('Note name')
  await name.fill('Ideas')
  await name.press('Enter')
  await page.getByRole('textbox',{name:'Markdown'}).focus()
  await page.keyboard.insertText('First idea')
  await page.keyboard.press('Control+s')
  await t.waitFor(() => assert.equal(read('Ideas.md'),'First idea'))
  assert.equal(connections,1)
  for (const path of ['instructions.md','skills','chats']) assert.ok(!existsSync(join(root,'.space',path)),path)
})

test('workspace setup starts with a user message in Chat and an agreed preference can be reviewed and undone', async t => {
  const path = '.space/instructions.md'
  const rule = 'Use YYYY-MM-DD in filenames.'
  const requests:{mode:string,context:Context,messages:ChatMessage[]}[] = []
  const {root,page,button,read,file,service} = await windowTest(t,{'Plan.md':'Existing plan'},{},{
    connect:connectFixture,
    async run({call,completed,prompt}) {
      requests.push(JSON.parse(prompt))
      const answer = await call({action:'ask',args:{question:'Save this date format for all filenames?'}})
      if (answer !== 'Yes') return
      await call({action:'patch',op:'preference',requested:true,args:{base:'absent',patch:'*** Begin Patch\n*** Add File: '+path+'\n+'+rule+'\n*** End Patch'}})
      completed('Saved your [preference](.space/instructions.md).',{id:'answer'})
    }
  })
  const chat = page.getByRole('complementary',{name:'Chat'})
  const input = chat.getByLabel('Message Codex')
  await file('Plan').click()
  await button('Search Space').click()
  const search = page.getByRole('dialog',{name:'Search Space'})
  const setup = search.getByRole('option',{name:/Set up with Codex/})
  const query = search.getByRole('combobox',{name:'Search Space'})
  for (const group of ['All','Commands']) {
    await search.getByRole('button',{name:group,exact:true}).click()
    await search.getByRole('option',{name:/Open chat/}).waitFor()
    assert.equal(await setup.count(),0)
    await query.fill('set up')
    await search.getByRole('option',{name:/Ask Codex.*One-time request/}).waitFor()
    assert.equal(await setup.count(),0)
    await query.fill('')
  }
  await search.getByRole('option',{name:/Open chat/}).click()
  await button('Connect Codex').click()
  assert.equal(await input.inputValue(),'')
  await input.fill('My first draft')
  await button('New chat').click()
  assert.equal(await input.inputValue(),'')
  const request = 'Help me set up this workspace. Can we use ISO dates in filenames?'
  await input.fill(request)
  await button('Chat history').click()
  await button('Draft · My first draft').waitFor()
  await button('Draft · '+request).click()
  assert.equal(await input.inputValue(),request)
  assert.equal(requests.length,0)
  assert.equal(service.workspace.history.rows().length,0)
  assert.ok(!existsSync(join(root,'.space/chats')))
  await button('Send').click()
  await chat.getByLabel('Your answer').fill('Yes')
  assert.equal(requests.length,1)
  assert.equal(requests[0].mode,'chat')
  assert.equal(requests[0].context.quote,undefined)
  assert.deepEqual(requests[0].messages.map(m => [m.role,m.text]),[['user',request]])
  assert.ok(!existsSync(join(root,path)))
  await button('Answer').click()
  await chat.getByRole('link',{name:'preference'}).click()
  await page.getByRole('main').getByText(rule,{exact:true}).waitFor()
  assert.equal(read(path),rule+'\n')
  const changes = chat.getByRole('region',{name:'Codex changes'})
  await changes.getByRole('button',{name:/instructions.md/}).click()
  await changes.getByText('+ '+rule).waitFor()
  await changes.getByRole('button',{name:'Undo',exact:true}).click()
  await button('Delete').click()
  await changes.getByRole('button',{name:'Redo',exact:true}).waitFor()
  assert.ok(!existsSync(join(root,path)))
  assert.ok(!existsSync(join(root,'.space/skills')))
  assert.equal(read('Plan.md'),'Existing plan')
})

test('editing matching titles keeps the fixed paths of personal guidance',async t => {
  const skill = '.space/skills/projects/SKILL.md'
  const rules = '.space/instructions.md'
  const {page,button,file,read} = await windowTest(t,{[skill]:'# SKILL',[rules]:'# instructions'})
  await button('Search Space').click()
  await page.getByRole('option',{name:/Show .space folder/}).click()
  await file('.space').click()
  const edit = async (name:string,path:string,heading:string) => {
    await file(name).click()
    await button('Edit Markdown').click()
    await page.getByRole('textbox',{name:'Markdown'}).focus()
    await page.keyboard.press('Control+a')
    await page.keyboard.insertText(heading)
    await page.keyboard.press('Control+s')
    await t.waitFor(() => assert.equal(read(path),heading))
  }
  await edit('instructions',rules,'# Preferences: filenames')
  await file('skills').click()
  await file('projects').click()
  await edit('SKILL',skill,'# Project notes')
})
