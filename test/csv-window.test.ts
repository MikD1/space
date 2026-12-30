import test from 'node:test'
import assert from 'node:assert/strict'
import { windowTest } from './browser.ts'
import { csvLimit } from '../shared/csv.ts'
import { serializeMetadata } from '../shared/views.ts'

const path = 'Expenses.csv'
const original = 'Description,Category,Amount\r\n"Train",Travel,32.50\r\nSoup,Food,6\r\nHotel,Travel,128\r\n'

test('CSV tabs share autosaved edits and local undo across the table and source', async t => {
  const {page,button,file,read,service} = await windowTest(t,{[path]:original,'Trip.md':'Trip'})
  const amount = page.locator('td[data-r="1"][data-c="2"]')
  const editor = page.getByRole('textbox',{name:'Edit Amount in row 1'})
  await file(path).click()
  await amount.waitFor()
  assert.equal(await amount.innerText(),'32.50')
  assert.equal(await page.locator('td:focus,td textarea').count(),0)
  assert.equal(await button('Edit Markdown').count(),0)
  assert.deepEqual(service.workspace.history.rows(),[])
  await amount.click()
  await editor.fill('47.50')
  await editor.press('Escape')
  assert.equal(await amount.innerText(),'32.50')
  await amount.click()
  await editor.fill('25')
  await editor.press('Control+z')
  assert.equal(await amount.innerText(),'32.50')
  await page.keyboard.press('Control+Shift+z')
  assert.equal(await amount.innerText(),'25')
  await amount.click()
  await editor.fill('42.50')
  await editor.press('Enter')
  const next = original.replace('32.50','42.50')
  await t.waitFor(()=>assert.equal(read(path),next),{timeout:5000})
  await button('Undo CSV edit').click()
  await page.getByRole('cell',{name:'25',exact:true}).waitFor()
  await button('Undo CSV edit').click()
  await page.getByRole('cell',{name:'32.50'}).waitFor()
  await button('Redo CSV edit').click()
  await page.getByRole('cell',{name:'25',exact:true}).waitFor()
  await button('Redo CSV edit').click()
  await button('Edit CSV text').click()
  const source = page.getByRole('textbox',{name:'CSV text'})
  await source.getByText(/"Train",Travel,42.50/).waitFor()
  await source.press('Control+Home')
  await source.press('End')
  await page.keyboard.type(' EUR')
  await source.press('Control+z')
  await source.getByText('Description,Category,Amount',{exact:true}).waitFor()
  await source.press('Control+Shift+z')
  await source.getByText('Description,Category,Amount EUR',{exact:true}).waitFor()
  await button('Show table').click()
  await button('Amount EUR').waitFor()
  assert.equal(read(path),next.replace('Amount','Amount EUR'))
  await file(path).click({modifiers:['Control']})
  await page.getByRole('tab',{name:path}).nth(1).waitFor()
  await button('Amount EUR').waitFor()
  await file('Trip').click()
  await t.waitFor(()=>assert.deepEqual(JSON.parse(read('.space/tabs.json')).targets,['file:'+path,'file:Trip.md']))
  await page.reload()
  await page.getByRole('tab',{name:path}).click()
  await button('Amount EUR').waitFor()
  assert.equal(await amount.innerText(),'42.50')
})

test('mixed line endings stay separate when removing the text between them in either editor',async t=>{
  const {page,button,file,read}=await windowTest(t,{[path]:'A\rX\nBee\n"Head\rX\nBee"'})
  await file(path).click()
  await button('Edit CSV text').click()
  const source=page.getByRole('textbox',{name:'CSV text'})
  await source.press('Control+Home')
  await source.press('ArrowDown')
  await source.press('Delete')
  await source.press('ArrowDown')
  await page.keyboard.type('Z')
  await button('Show table').click()
  await page.getByRole('cell',{name:'ZBee',exact:true}).waitFor()
  await page.locator('td[data-r="3"][data-c="0"]').click()
  const cell=page.locator('td textarea')
  await cell.fill('Head\n\nBee')
  assert.equal(await cell.inputValue(),'Head\n\nBee')
  await cell.press('Control+s')
  await t.waitFor(()=>assert.equal(read(path),'A\r\n\nZBee\n"Head\r\n\nBee"'))
})

test('clicking the next cell after a long edit keeps its value and an immediate rename saves both',async t=>{
  const {page,file,read,tab}=await windowTest(t,{[path]:'A,B,C,D,E,F,G,H,I\nx,y,z,1,2,3,4,5,6'})
  await file(path).click()
  await page.getByRole('cell',{name:'x',exact:true}).click()
  const long='this is a very long text value that wraps'
  await page.locator('td textarea').fill(long)
  // The click is above the vertically centered value in the enlarged row.
  await page.getByRole('cell',{name:'y',exact:true}).click({position:{x:18,y:3}})
  const cell=page.getByRole('textbox',{name:'Edit B in row 1'})
  await cell.press('End')
  await page.keyboard.type('!')
  await file(path).press('F2')
  const name=page.getByRole('textbox',{name:'Rename'})
  await name.fill('Fares.csv')
  await name.press('Enter')
  await tab('Fares.csv').waitFor()
  assert.equal(read('Fares.csv'),'A,B,C,D,E,F,G,H,I\n'+long+',y!,z,1,2,3,4,5,6')
})

test('switching to source on an external CSV error keeps focus in the rename field',async t=>{
  const {page,file,read,put,service}=await windowTest(t,{[path]:original})
  await file(path).click()
  await page.getByRole('table').waitFor()
  await file(path).press('F2')
  const name=page.getByRole('textbox',{name:'Rename'})
  await name.fill('New')
  put(path,'A,B\nx')
  service.workspace.poll()
  await page.getByRole('textbox',{name:'CSV text'}).waitFor()
  await page.keyboard.type('.csv')
  assert.equal(await name.inputValue(),'New.csv')
  assert.equal(read(path),'A,B\nx')
})

test('a concurrent CSV update preserves the draft and the new disk contents for comparison',async t=>{
  const {page,button,file,read,put,service}=await windowTest(t,{[path]:original})
  await file(path).click()
  await page.getByRole('cell',{name:'32.50'}).click()
  await page.locator('td textarea').fill('47.50')
  const disk=original.replace('32.50','50.25')
  put(path,disk)
  service.workspace.poll()
  await button('Compare').click()
  const dialog=await page.getByRole('dialog').innerText()
  assert.match(dialog,/47\.50/)
  assert.match(dialog,/50\.25/)
  assert.equal(read(path),disk)
  await button('Discard draft').click()
  await page.getByRole('cell',{name:'50.25'}).waitFor()
  assert.equal(await button('Undo CSV edit').isDisabled(),true)
})

test('adding a row to a long CSV scrolls the new editor into view',async t=>{
  const {page,button,file,read}=await windowTest(t,{[path]:'Code;Name\r\n'+'A;B\r\n'.repeat(10000)})
  await file(path).click()
  await button('Add row').click()
  const field=page.getByRole('textbox',{name:'Edit Code in row 10001'})
  await field.waitFor()
  assert.equal(await field.evaluate(e=>document.activeElement===e),true)
  await field.fill('0012')
  await field.press('Tab')
  await page.keyboard.press('Enter')
  await page.keyboard.type('First')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type('second')
  await page.keyboard.press('Control+s')
  await t.waitFor(()=>assert.ok(read(path).endsWith('0012;"First\nsecond"\r\n')),{timeout:5000})
})

test('row and column controls cover blank files, cancellation, insertion, renaming and deletion',async t=>{
  const {page,file,button,read}=await windowTest(t,{'New.CSV':''},{viewport:{width:1080,height:690}})
  const menu=(name:string)=>page.getByRole('menuitem',{name,exact:true}).click()
  const dialog=page.getByRole('dialog')
  const submit=async(name:string)=>{
    await dialog.getByRole('button',{name,exact:true}).click()
    await dialog.waitFor({state:'hidden'})
  }
  const save=async(expected:string)=>{
    await page.keyboard.press('Control+s')
    await t.waitFor(()=>assert.equal(read('New.CSV'),expected))
  }
  await file('New.CSV').click()
  await button('Add column').click()
  await dialog.getByRole('textbox').fill('Receipt')
  await submit('Add column')
  await button('Add row').click()
  const cell=page.locator('td textarea')
  await cell.fill('0012')
  await cell.press('Tab')
  await button('Receipt').click()
  await menu('Insert column right')
  await dialog.getByRole('textbox').fill('City')
  await submit('Add column')
  await button('City').click()
  await menu('Rename column')
  await dialog.getByRole('textbox').fill('Place')
  await submit('Rename')
  await page.locator('[data-r="1"][data-c="1"]').click()
  await cell.fill('Lisbon, PT')
  await cell.press('Enter')
  await save('Receipt,Place\n"0012","Lisbon, PT"')
  await button('Row 1 actions').click()
  await menu('Insert row above')
  await button('Row 2 actions').waitFor()
  await button('Row 1 actions').click()
  await menu('Delete row')
  await submit('Delete row')
  await button('Place').click()
  await menu('Delete column')
  await submit('Cancel')
  await save('Receipt,Place\n"0012","Lisbon, PT"')
  await button('Place').click()
  await menu('Delete column')
  await submit('Delete column')
  await save('Receipt\n"0012"')
})

test('CSV uses complete text, falls back on invalid input and keeps protected previews read-only',async t=>{
  const raw='name,price\n"Билет",42\n<img src="https://example.invalid/x">\n<script>throw 1</script>'
  const {page,button,file,read,put,service}=await windowTest(t,{
    [path]:raw,'Oversize.csv':'x'.repeat(csvLimit+1),'Broken.csv':Buffer.from([1,0,2]),
    '.space/attachments/Saved.csv':original,'Link.md':'[Download](.space/attachments/Saved.csv)'
  })
  await file(path).click()
  const source=page.getByRole('textbox',{name:'CSV text'})
  await source.getByText(/Билет/).waitFor()
  assert.deepEqual(await source.locator('.cm-line').allTextContents(),raw.split('\n'))
  assert.equal(await source.locator('script,img').count(),0)
  assert.equal(read(path),raw)
  await button('Go to error').click()
  assert.equal(await source.evaluate(()=>getSelection()?.anchorNode?.textContent),raw.split('\n')[2])
  await source.press('Control+a')
  await page.keyboard.insertText('name,price\n"Билет",42')
  await button('Show table').click()
  await page.getByRole('cell',{name:'Билет'}).waitFor()
  await file('Oversize.csv').click()
  await page.getByText(/Truncated preview/).waitFor()
  assert.equal(await button('Edit CSV text').count(),0)
  assert.equal(await page.getByRole('textbox',{name:'Plain text'}).getAttribute('aria-readonly'),'true')
  await file('Broken.csv').click()
  await page.getByText('Preview unavailable for this file type.').waitFor()
  put('Broken.csv','A,B\n12,34')
  service.workspace.poll()
  await page.getByRole('cell',{name:'12'}).waitFor()
  put('Broken.csv','a'.repeat(csvLimit+1))
  service.workspace.poll()
  await page.getByText(/Truncated preview/).waitFor()
  assert.equal(await button('Edit CSV text').count(),0)
  await file('Link').click()
  await page.getByRole('link',{name:'Download'}).click()
  await page.getByRole('textbox',{name:'Plain text'}).waitFor()
  assert.equal(await button('Edit CSV text').count(),0)
})

test('edits in a filtered view follow source positions, refresh across tabs and undo through history',async t=>{
  const settings={source:path}
  const implementation='travel'
  const {page,file,tab,read,button,service}=await windowTest(t,{
    [path]:original,
    'Travel.view.md':'- View: travel\n- Settings: '+JSON.stringify(settings)+'\n',
    '.space/views/travel/view.md':serializeMetadata({name:'Travel',implementation,settings}),
    '.space/views/travel/styles.css':'',
    '.space/views/travel/index.html':'<main></main><output></output>',
    '.space/views/travel/view.js':`
      const main=document.querySelector('main')
      const report=err=>document.querySelector('output').textContent=err.message
      let version=0
      async function draw(){
        const id=++version
        const {path,rev:base,rows}=await Space.query('csv',{path:Space.settings.source})
        if(id!==version)return
        const sorted=rows.map((values,row)=>({values,row})).filter(item=>item.values[1]==='Travel')
          .sort((a,b)=>Number(b.values[2])-Number(a.values[2]))
        const row=sorted[0].row
        const actions=[
          {name:'fix',description:'Correct the largest fare',action:'editCsv',args:{path,base,edit:{kind:'set',row,column:2,value:'130'}}},
          {name:'add',description:'Add taxi',action:'editCsv',args:{path,base,edit:{kind:'insertRow',row:rows.length,values:['Taxi','Travel','22']}}},
          {name:'remove',description:'Remove last expense',action:'editCsv',args:{path,base,edit:{kind:'deleteRow',row:rows.length-1}}},
          {name:'open',description:'Open source',action:'open',args:{path,base}}
        ]
        await Space.publish({actions})
        if(id!==version)return
        main.replaceChildren(sorted.map(x=>x.values[0]+' '+x.values[2]).join(' / '),
          ...actions.map(a=>Space.ui.button(a.name,e=>Space.invoke(e,a.name).catch(report))))
      }
      const refresh=()=>draw().catch(report)
      Space.subscribe(refresh)
      refresh()`
  })
  await file(path).click()
  await page.getByRole('cell',{name:'128'}).waitFor()
  await file('Travel').click({modifiers:['Control']})
  const frame=page.frameLocator('iframe')
  const click=(name:string)=>frame.getByRole('button',{name,exact:true}).click()
  const check=(summary:string)=>t.waitFor(async()=>assert.ok((await frame.locator('main').innerText()).startsWith(summary)))
  await check('Hotel 128 / Train 32.50')
  assert.deepEqual(service.workspace.history.rows(),[])
  await click('fix')
  await check('Hotel 130 / Train 32.50')
  assert.equal(read(path),original.replace('128','130'))
  await button('Undo').click()
  await check('Hotel 128 / Train 32.50')
  assert.equal(read(path),original)
  await click('add')
  await check('Hotel 128 / Train 32.50 / Taxi 22')
  await click('remove')
  await t.waitFor(()=>assert.equal(read(path),original))
  await tab(path).click()
  await page.getByRole('cell',{name:'32.50'}).click()
  await page.locator('td textarea').fill('52')
  await tab('Travel').click()
  await check('Hotel 128 / Train 52')
  await click('open')
  await page.getByRole('cell',{name:'52'}).waitFor()
  await button('Back').click()
  await check('Hotel 128 / Train 52')
  assert.equal(read(path),original.replace('32.50','52'))
})
