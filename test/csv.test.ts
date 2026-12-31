import test from 'node:test'
import assert from 'node:assert/strict'
import { csvLimit, csvPath, csvRecords, editCsv, parseCsv, type CsvEdit } from '../shared/csv.ts'

test('CSV paths stay in ordinary workspace folders and accept mixed case extensions', () => {
  for (const path of ['Costs.csv','Data/Рынок.CsV','Data/.private/a.CSV']) assert.ok(csvPath(path))
  for (const path of ['Costs.csv.md','Costs.csv/','Costs.csv\n','/etc/test.csv','A//B.csv','../Costs.csv',
    'Notes/./Costs.csv','Data\\Costs.csv','Folder/.git/test.csv','.GIT/a.csv','.SPACE/attachments/Costs.csv',
    'Notes/../.space/data.csv','nul\0.csv','\ud800.csv','x'.repeat(4093)+'.csv']) assert.ok(!csvPath(path))
})

test('CSV records have positional string fields, quoted separators, quotes and multiline values', () => {
  const csv = '\ufeff"Name, ""alias""";Code;Code;\r\n"North;\nSouth";0012;1,20;=1+1\r\n Café ;;🫖 ;\n'
  assert.deepEqual(parseCsv(csv), {
    header:['Name, "alias"','Code','Code',''],
    rows:[['North;\nSouth','0012','1,20','=1+1'],[' Café ','','🫖 ','']]
  })
  assert.deepEqual(parseCsv('"A\n;B",C\r"a\r\nb",""\r'),{header:['A\n;B','C'],rows:[['a\r\nb','']]})
  assert.deepEqual(parseCsv('A\n\nx\n'),{header:['A'],rows:[[''],['x']]})
  assert.deepEqual(parseCsv(',\n,'),{header:['',''],rows:[['','']]})
})

test('edits retain unmodified spelling, mixed record endings, BOM and duplicate record identities', () => {
  const head = '\ufeff"Item";"Note";Value\r\n'
  const raw = 'Train;"a\r\nb";1,20'
  const csv = head+raw+'\n'+raw+'\r\n'
  const {bom,sep,records} = csvRecords(csv)
  assert.equal(records.length,3)
  assert.equal(bom+records.map(({fields,ending}) => fields.join(sep)+ending).join(''),csv)
  assert.equal(editCsv(csv,{kind:'set',row:0,column:1,value:'a\r\nb'}),csv)
  const next = editCsv(csv,{kind:'set',row:1,column:1,value:'"x";y\nz'})
  assert.equal(next,head+raw+'\nTrain;"""x"";y\nz";1,20\r\n')
  assert.equal(parseCsv(next).rows[1][1],'"x";y\nz')
  assert.equal(editCsv(csv,{kind:'updateRow',row:1,changes:[
    {column:0,value:'Book; "A"'},{column:1,value:'"x";y\nz'}
  ]}),head+raw+'\n"Book; ""A""";"""x"";y\nz";1,20\r\n')
  assert.equal(editCsv(csv,{kind:'insertRow',row:1,values:['Tea','one;two','9,50']}),
    head+raw+'\nTea;"one;two";9,50\n'+raw+'\r\n')
  assert.equal(editCsv(csv,{kind:'insertRow',row:2,values:['','','']}),csv+';;\r\n')
  assert.equal(editCsv(csv,{kind:'deleteRow',row:0}),head+raw+'\r\n')
  assert.equal(editCsv(csv,{kind:'deleteRow',row:1}),head+raw+'\n')
})

test('inserting and removing the final row respects the absence of a terminal newline', () => {
  for (const text of ['A,B','A,B\r\n1,2','A,B\n"1","2"\n']) {
    const row = parseCsv(text).rows.length
    const next = editCsv(text,{kind:'insertRow',row,values:['3','4']})
    assert.equal(next.endsWith('\n'),text.endsWith('\n'))
    assert.equal(editCsv(next,{kind:'deleteRow',row}),text)
  }
  assert.equal(editCsv('A,B\r\n1,2',{kind:'insertRow',row:1,values:['3','4']}),'A,B\r\n1,2\r\n3,4')
  assert.equal(editCsv('A\n\nX',{kind:'deleteRow',row:1}),'A\n""')
})

test('header edits keep strings and quoting across repeated names and new blank columns', () => {
  const csv = 'Name,Name\r\n"first",second\n"a""b",last'
  const renamed = editCsv(csv,{kind:'renameColumn',column:1,name:'Code, "SKU"'})
  assert.equal(renamed,'Name,"Code, ""SKU"""\r\n"first",second\n"a""b",last')
  const more = editCsv(renamed,{kind:'insertColumn',column:1,name:'Notes'})
  assert.equal(more,'Name,Notes,"Code, ""SKU"""\r\n"first",,second\n"a""b",,last')
  assert.equal(editCsv(more,{kind:'deleteColumn',column:1}),renamed)
  assert.equal(editCsv(csv,{kind:'insertColumn',column:2,name:'End'}),'Name,Name,End\r\n"first",second,\n"a""b",last,')
  assert.equal(editCsv(csv,{kind:'insertColumn',column:0,name:'Start'}),'Start,Name,Name\r\n,"first",second\n,"a""b",last')
})

test('a new table can start with one column and hold one blank record', () => {
  for (const bom of ['','\ufeff']) {
    assert.deepEqual(parseCsv(bom),{header:[],rows:[]})
    const header = editCsv(bom,{kind:'insertColumn',column:0,name:'A;B'})
    assert.equal(header,bom+'"A;B"')
    const blank = editCsv(header,{kind:'insertRow',row:0,values:['']})
    assert.equal(blank,header+'\n""')
    const entered = editCsv(blank,{kind:'set',row:0,column:0,value:'☕, tea'})
    assert.deepEqual(parseCsv(entered),{header:['A;B'],rows:[['☕, tea']]})
    assert.equal(editCsv(entered,{kind:'deleteRow',row:0}),header)
  }
})

test('structural edits cannot turn data punctuation or a leading character into file syntax', () => {
  const single = editCsv('Name;"Price, EUR"\r\nCoffee;1,50\r\nTea;1,80',{kind:'deleteColumn',column:0})
  assert.deepEqual(parseCsv(single),{header:['Price, EUR'],rows:[['1,50'],['1,80']]})
  const renamed = editCsv('A,B\n1,2',{kind:'renameColumn',column:0,name:'A;B;C'})
  assert.deepEqual(parseCsv(renamed),{header:['A;B;C','B'],rows:[['1','2']]})
  assert.equal(editCsv('A;B,C\n1,2',{kind:'renameColumn',column:1,name:'D;E'}),'A;B,"D;E"\n1,2')
  const bom = editCsv('A,\ufeffB\n1,2',{kind:'deleteColumn',column:0})
  assert.deepEqual(parseCsv(bom),{header:['\ufeffB'],rows:[['2']]})
  assert.equal(editCsv('\ufeff\ufeffA\n1',{kind:'set',row:0,column:0,value:'2'}),'\ufeff\ufeffA\n2')
  const empty = editCsv('A,B\n,1',{kind:'deleteColumn',column:1})
  assert.deepEqual(parseCsv(empty),{header:['A'],rows:[['']]})
  const mixed = editCsv('A\rfoo\nbar',{kind:'set',row:0,column:0,value:''})
  assert.deepEqual(parseCsv(mixed),{header:['A'],rows:[[''],['bar']]})
})

test('reject invalid syntax, edits outside the source and broken Unicode', () => {
  for (const text of ['a,b\n1','a\n1,2','a,b\n\n','a,b\n"c,d','a,b\n"c"suffix,d','a\na"b','a\n\0','a\n\ud800']) {
    assert.throws(()=>parseCsv(text))
    assert.throws(()=>editCsv(text,{kind:'insertColumn',column:0,name:'X'}))
  }
  const rejected:CsvEdit[] = [
    {kind:'updateRow',row:0,changes:[]},
    {kind:'updateRow',row:0,changes:[{column:0,value:'x'},{column:0,value:'y'}]},
    {kind:'updateRow',row:1,changes:[{column:0,value:'x'}]},
    {kind:'updateRow',row:0,changes:[{column:0,value:'x'},{column:2,value:'y'}]},
    {kind:'set',row:-1,column:0,value:'oops'}, {kind:'set',row:1,column:0,value:'oops'},
    {kind:'set',row:0,column:2,value:'oops'}, {kind:'set',row:0,column:0,value:'\0'},
    {kind:'deleteRow',row:0.5}, {kind:'deleteRow',row:NaN}, {kind:'insertRow',row:0,values:['only one']},
    {kind:'insertRow',row:2,values:['too','far']}, {kind:'insertRow',row:1,values:['ok','\udfff']},
    {kind:'insertColumn',column:3,name:'bad'}, {kind:'deleteColumn',column:-1},
    {kind:'renameColumn',column:1,name:'\ud800'}
  ]
  for (const edit of rejected) assert.throws(()=>editCsv('a,b\n1,2',edit))
  assert.throws(()=>editCsv('a\nb',{kind:'deleteColumn',column:0}))
  assert.throws(()=>editCsv('',{kind:'insertRow',row:0,values:[]}))
})

test('check file bytes and table complexity both on read and after edits', () => {
  const text='💡'.repeat(csvLimit/4)
  assert.equal(parseCsv(text).header[0],text)
  assert.throws(()=>parseCsv(text+'x'),/1 MiB/)
  assert.throws(()=>editCsv(text,{kind:'insertColumn',column:0,name:'z'}),/1 MiB/)
  assert.throws(()=>parseCsv(','.repeat(1_000)),/1,000/)
  assert.throws(()=>editCsv(','.repeat(999),{kind:'insertColumn',column:0,name:'z'}),/1,000/)
  const full = (','.repeat(999)+'\n').repeat(100)
  assert.throws(()=>parseCsv(full+','.repeat(999)),/100,000/)
  assert.throws(()=>editCsv(full,{kind:'insertRow',row:0,values:Array(1_000).fill('')}),/100,000/)
})
