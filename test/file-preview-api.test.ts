import test from 'node:test'
import assert from 'node:assert/strict'
import { linkSync, symlinkSync, truncateSync } from 'node:fs'
import { join } from 'node:path'
import { local } from './control.ts'
import type { Snapshot } from '../shared/api.ts'
import { rev } from '../server/store.ts'

const MiB = 1024 * 1024

test('previews use the requested tree revision and end truncated text at a UTF-8 boundary',async t => {
  const first = 'a'.repeat(MiB-1)
  const {app,put} = await local(t,{
    plain:first+'🧭',
    'Empty.csv':'',
    'script.html':'<script>run()</script>\r\n',
    'Broken.json':Buffer.from([0x61,0xf0]),
    'Archive.bin':Buffer.from([65,0,66])
  })
  const {tree} = await app.execute('local','snapshot',{}) as Snapshot
  const read = (path:string) => app.execute('local','preview',{path,base:tree.find(e=>e.path===path)!.rev})
  assert.deepEqual(await read('plain'),{kind:'text',text:first,truncated:true,size:MiB+3})
  assert.deepEqual(await read('Empty.csv'),{kind:'text',text:'',truncated:false,size:0})
  const text = '<script>run()</script>\r\n'
  assert.deepEqual(await read('script.html'),{kind:'text',text,truncated:false,size:text.length})
  assert.deepEqual(await read('Broken.json'),{kind:'binary',size:2})
  assert.deepEqual(await read('Archive.bin'),{kind:'binary',size:3})
  assert.deepEqual(app.workspace.history.rows(),[])
  put('Empty.csv','new')
  put('plain',first+'🌏')
  await assert.rejects(read('Empty.csv'),/changed/)
  await assert.rejects(read('plain'),/changed/)
})

test('preview returns only fixed raster MIME types and rejects oversized images',async t => {
  const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64')
  const path = '.space/attachments/2026-12/Map.GIF'
  const {app,root,put} = await local(t,{[path]:gif, 'Vector.svg':'<svg/>'})
  const preview = (path:string,base:string) => app.execute('local','preview',{path,base})
  assert.deepEqual(await preview(path,rev(gif)),{
    kind:'image',size:gif.length,mime:'image/gif',base64:gif.toString('base64')
  })
  assert.deepEqual(await preview('Vector.svg',rev(Buffer.from('<svg/>'))),{
    kind:'text',size:6,truncated:false,text:'<svg/>'
  })
  await assert.rejects(preview(path,'stale'),/changed/)
  put('Large.jpg','')
  truncateSync(join(root,'Large.jpg'),20*MiB+1)
  await assert.rejects(preview('Large.jpg','ignored'),/20 MiB/)
})

test('preview remains browser-only and uses normal workspace path restrictions',async t => {
  const {app,root,send,call} = await local(t,{'Data.txt':'hello','Note.md':'hello','Print.PDF':'hello'})
  const base = rev(Buffer.from('hello'))
  const args = {path:'Data.txt',base}
  await send('reader')
  await assert.rejects(call('preview',args),/User action required/)
  assert.throws(()=>app.workspace.execute('preview',args,undefined,{window:'me',assignment:'reader'}),/browser/)
  await assert.rejects(app.execute('local','preview',{path:'Missing.txt',base}),{message:'File unavailable: Missing.txt'})
  for (const path of ['Note.md','Print.PDF'])
    await assert.rejects(app.execute('local','preview',{path,base}),/File preview unavailable/)
  symlinkSync('Data.txt',join(root,'soft'))
  linkSync(join(root,'Data.txt'),join(root,'hard'))
  for (const path of ['.git/HEAD','.space/settings.json','.space/chats/c.md','.space/pending/job-reader.json',
    '.space/tabs.json','.space/assignments/reader.json','../Data.txt','/Data.txt','soft','hard']) {
    await assert.rejects(app.execute('local','preview',{path,base}),/Protected|Unsafe/)
  }
})
