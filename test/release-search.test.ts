import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import type { Driver } from '../server/driver.ts'
import { readTranscript, searchResult, transcript, writeTranscript, type Transcript } from '../shared/search.ts'
import { releaseTest } from './release.ts'
import { connectFixture } from './fixture.ts'

const question = 'Which finish did we settle on for the bathroom renovation?'
const archive:Transcript = {
  id:'remodel',title:'Spring repairs',messages:[
    {role:'assistant',id:'proposal',text:'How about ivory tiles for the restroom?'},
    {role:'user',id:'rejection',text:'I ruled out ivory tiles.'},
    {role:'assistant',id:'alternatives',text:'Would you prefer cobalt or sage tiles?'},
    {role:'user',id:'decision',text:'I chose sage. It matches the towels.'}
  ]
}

// The controlled model sees only the prompt and the private tools handed to this
// attempt. The deciding message has no search term, so it needs the transcript.
function researcher(t:TestContext) {
  const hits:string[] = []
  const read:string[] = []
  let conversation = ''
  const driver:Driver = {
    connect:connectFixture,
    async run({call,completed,prompt}) {
      const request = JSON.parse(prompt)
      conversation = request.conversation
      assert.equal(request.messages.length,1)
      assert.equal(request.messages[0].text,question)
      async function search(query:string) {
        const found = new Set<string>()
        let cursor:number|undefined = 0
        do {
          const args = {query,scope:'chats',limit:1,cursor}
          const page = await t.waitFor(async () => {
            const result = searchResult.parse(await call({action:'search',args}))
            assert.equal(result.coverage.indexing,false)
            return result
          })
          assert.deepEqual(page.coverage,{indexing:false,partial:false,skipped:[],indexed:3,total:3})
          if (page.next !== undefined) assert.ok(page.next > cursor)
          for (const hit of page.items) {
            assert.equal(hit.kind,'chat')
            hits.push(query+'/'+(hit.conversation === conversation ? 'current' : hit.conversation+'/'+hit.message))
            if (hit.conversation !== conversation) found.add(hit.conversation)
          }
          cursor = page.next
        } while (cursor !== undefined)
        return found
      }

      let candidates = await search('bathroom renovation')
      if (!candidates.size) candidates = await search('tiles')
      for (const id of candidates) {
        const source = transcript.parse(await call({action:'transcript',args:{conversation:id}}))
        read.push(source.id)
        if (!source.messages.some(m => /restroom/i.test(m.text))) continue
        const statements = source.messages.filter(m => m.role === 'user')
        const choice = statements.findLast(m => /^I chose /.test(m.text))
        const evidence = choice ?? statements.findLast(m => /^I ruled out /.test(m.text))
        if (!evidence) continue
        const gap = choice ? '' : ' I found no final choice.'
        completed(evidence.text.replace(/^I /,'You ')+gap+' [Source](space:chat/'+source.id+'/'+evidence.id+')',{id:'answer'})
        return
      }
      completed('I found no relevant discussion.',{id:'answer'})
    }
  }
  return {driver,hits,read,get conversation(){return conversation}}
}

for (const decided of [true,false]) {
  test('release · a paraphrased question '+(decided ? 'cites the later choice' : 'leaves a rejected proposal unresolved'),async t => {
    const copy = structuredClone(archive)
    if (!decided) copy.messages = copy.messages.filter(m => m.id !== 'decision')
    const model = researcher(t)
    const path = '.space/chats/remodel.md'
    const {page,read,service} = await releaseTest(t,{
      [path]:writeTranscript(copy),
      '.space/chats/garden.md':writeTranscript({id:'garden',title:'Patio',messages:[
        {role:'user',id:'outside',text:'I chose graphite tiles for the patio.'}
      ]})
    },model.driver)
    const chat = page.getByRole('complementary',{name:'Chat'})
    await page.getByRole('button',{name:'Chat',exact:true}).click()
    await chat.getByRole('button',{name:'Connect Codex'}).click()
    await chat.getByLabel('Message Codex').fill(question)
    await chat.getByRole('button',{name:'Send'}).click()
    const answer = chat.getByRole('article').filter({has:page.getByRole('link',{name:'Source'})})
    const text = decided ? 'You chose sage. It matches the towels.' : 'You ruled out ivory tiles. I found no final choice.'
    const message = decided ? 'decision' : 'rejection'
    await answer.getByText(text+' Source',{exact:true}).waitFor()
    assert.deepEqual(model.hits,[
      'bathroom renovation/current','tiles/garden/outside','tiles/remodel/proposal',
      'tiles/remodel/rejection','tiles/remodel/alternatives'
    ])
    assert.deepEqual(model.read,['garden','remodel'])
    const saved = readTranscript(read('.space/chats/'+model.conversation+'.md'))
    assert.deepEqual(saved.messages.map(m => m.text),[question,text+' [Source](space:chat/remodel/'+message+')'])
    await answer.getByRole('link',{name:'Source'}).click()
    const selected = chat.locator('article[aria-current=true]')
    await selected.getByText(copy.messages.find(m => m.id === message)!.text,{exact:true}).waitFor()
    assert.equal(await selected.getAttribute('data-message'),message)
    assert.deepEqual(readTranscript(read(path)),copy)
    assert.equal(service.workspace.history.rows().length,0)
  })
}
