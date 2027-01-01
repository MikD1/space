import assert from 'node:assert/strict'
import { once } from 'node:events'
import {
  closeSync, existsSync, linkSync, mkdirSync, openSync, readFileSync, readdirSync,
  renameSync, statSync, symlinkSync, writeFileSync, writeSync
} from 'node:fs'
import { connect } from 'node:net'
import { basename, dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import test from 'node:test'
import { crc32 } from 'node:zlib'
import { imageCopies } from '../server/agent-images.ts'
import { script } from '../server/codex-sandbox.ts'
import type { ReadBytesResult } from '../shared/api.ts'
import { openInput } from '../server/input-file.ts'
import { privateTools } from '../server/mcp.ts'
import { rev } from '../server/store.ts'
import { local } from './control.ts'

const MiB = 1024*1024

test('inventory and read resume raw files beyond command output, scratch and 32-bit offsets',async t => {
  const ordinary = Buffer.from([0,255,1,7])
  const {root,put,call,send,job,agent,control} = await local(t,{'Ordinary.data':ordinary})
  const folder = 'Incoming'
  for (let i=0;i<405;i++) put(folder+'/'+i+'.xyz','')
  const path = folder+'/Sample.opaque'
  const fd = openSync(join(root,path),'wx')
  const last = 6*1024*MiB
  try {
    writeSync(fd,ordinary,0,ordinary.length,256*MiB)
    writeSync(fd,ordinary,0,ordinary.length,last)
  } finally { closeSync(fd) }
  await send('input')
  type Page = {items:{path:string,rev:string}[],next?:{at:number,inventory:string}}
  const inventory = (cursor?:Page['next']) => call('files',{folder,inventory:true,cursor}) as Promise<Page>
  const first = await inventory(), second = await inventory(first.next), third = await inventory(second.next)
  assert.deepEqual([first.items.length,second.items.length,third.items.length,third.next],[200,200,6,undefined])
  const all = [...first.items,...second.items,...third.items]
  assert.equal(new Set(all.map(item => item.path)).size,406)
  const base = all.find(item => item.path===path)!.rev
  const get = (args:object) => call('read',{path,as:'bytes',rev:base,...args}) as Promise<ReadBytesResult>
  const start = await get({offset:256*MiB,length:2})
  assert.equal(start.size,last+4)
  assert.equal(start.next,256*MiB+2)
  assert.deepEqual(Buffer.from(start.base64,'base64'),ordinary.subarray(0,2))
  const rest = await get({offset:start.next,length:2})
  assert.deepEqual(Buffer.from(rest.base64,'base64'),ordinary.subarray(2))
  const end = await get({offset:last})
  assert.equal(end.next,undefined)
  assert.deepEqual(Buffer.from(end.base64,'base64'),ordinary)
  assert.equal((await get({offset:last+4})).base64,'')
  assert.equal((await get({path:'Ordinary.data',rev:rev(ordinary)})).base64,end.base64)
  for (const invalid of [{offset:-1},{offset:0.5},{length:4097},{length:0},{offset:last+5},{path:'../private'}])
    await assert.rejects(get(invalid))

  const tools = await privateTools(root,{})
  try {
    const command = 'set -eo pipefail\ntest ! -w '+path+'\nhead -c 268435460 '+path+' | tail -c 4 | base64\ntail -c 4 '+path+' | base64'
    const result = await script(root,dirname(tools.path),command,t.signal,{})
    assert.deepEqual(result,{code:0,stdout:(end.base64+'\n').repeat(2),stderr:''})
  } finally { await tools.close() }

  // Replacing an Incoming file invalidates the cursor even at the same path.
  put(folder+'/Replacement',ordinary)
  renameSync(join(root,folder,'Replacement'),join(root,path))
  await assert.rejects(get({}),/Input changed/)
  await assert.rejects(inventory(first.next),/inventory changed/)
  const old = control.turn
  const {attempt} = await job('input')
  await agent({action:'stop',id:'input',attempt})
  await agent({action:'retry',id:'input',attempt})
  await assert.rejects(old.call({action:'read',args:{path,as:'bytes',rev:base}}))
  await assert.rejects(get({}),/Input changed/)
  const fresh = await inventory()
  assert.notDeepEqual(fresh.next,first.next)
})

// A valid ancillary PNG text chunk allows a large test without expanding
// millions of pixels in a decoder. Both length and CRC cover the added data.
function largePng(value:number) {
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC','base64')
  const chunk = Buffer.alloc(22*MiB,65+value)
  chunk.writeUInt32BE(chunk.length-12)
  chunk.write('tEXtDescription\0',4)
  chunk.writeUInt32BE(crc32(chunk.subarray(4,-4)),chunk.length-4)
  return Buffer.concat([pixel.subarray(0,-12),chunk,pixel.subarray(-12)])
}

test('private preparation streams distinct large originals, checks revisions and cancels partial copies',async t => {
  const {root,put,send,app,control} = await local(t)
  await send('large')
  const tools = await privateTools(root,{})
  const dir = dirname(tools.path), images = join(dir,'images')
  const controller = new AbortController()
  const prepare = imageCopies(dir,controller.signal)
  const {turn} = control
  const request = (path:string) => ({path,rev:app.workspace.store.revision(path)})
  try {
    for (let i=0;i<3;i++) {
      const png = largePng(i), path = 'Incoming/'+i+'.png'
      put(path,png)
      const image = await prepare(turn,request(path))
      assert.equal(image.path,'/space/images/'+rev(png)+'.png')
      const copy = join(images,basename(image.path))
      assert.equal(statSync(copy).mode & 0o777,0o600)
      assert.equal(rev(readFileSync(copy)),rev(png))
    }
    assert.equal(readdirSync(images).length,3)
    const path = 'Incoming/2.png'
    const stale = request(path)
    const preparing = prepare(turn,stale)
    put(path,'changed')
    await assert.rejects(preparing,/changed/)
    await assert.rejects(prepare(turn,stale),/changed/)

    const partial = prepare(turn,request('Incoming/1.png'))
    controller.abort()
    await assert.rejects(partial,/abort/i)
    assert.deepEqual(readdirSync(dir).sort(),['empty','images','scratch','space.sock'])
    assert.equal(readdirSync(images).length,3)
    assert.equal(app.workspace.store.git(['ls-files','--','Incoming']).length,0)
  } finally { await tools.close() }
  assert.ok(!existsSync(dir))
})

test('scratch isolation rejects links, private paths, stale selections and an earlier attempt',async t => {
  const {root,send,control,put} = await local(t)
  await send('scratch')
  const {turn} = control
  const tools = await privateTools(root,{})
  const dir = dirname(tools.path)
  const scratch = join(dir,'scratch')
  const path = '/scratch/selected.preview', base = rev(Buffer.from('selected'))
  const invoke = async (target:typeof tools) => {
    target.activate(turn,'main')
    const socket = connect(target.path)
    await once(socket,'connect')
    const replies = createInterface({input:socket})[Symbol.asyncIterator]()
    let id = 0
    return async (path:string) => {
      const params = {name:'prepare_image',arguments:{path,rev:base}}
      socket.write(JSON.stringify({id:++id,method:'tools/call',params})+'\n')
      return JSON.parse((await replies.next()).value!).result
    }
  }
  try {
    const prepare = await invoke(tools)
    put('Incoming/safe','selected')
    put('.space/pending/private','selected')
    symlinkSync(join(root,'Incoming'),join(scratch,'alias'))
    symlinkSync(join(root,'Incoming/safe'),join(scratch,'link'))
    symlinkSync(join(root,'Incoming'),join(root,'alias'))
    linkSync(join(root,'.space/pending/private'),join(scratch,'hardlink'))
    mkdirSync(join(scratch,'folder'))
    for (const bad of ['.git/HEAD','.space/pending/private','.space/settings.json','/etc/passwd','alias/safe',
      '/scratch/../space.sock','/scratch/alias/safe','/scratch/link','/scratch/hardlink','/scratch/folder']) {
      const result = await prepare(bad)
      assert.equal(result.isError,true,bad)
      assert.doesNotMatch(result.content[0].text,/\/tmp\//)
    }
    assert.throws(() => openInput(root,'alias/safe'))
    writeFileSync(join(scratch,'selected.preview'),'stale')
    assert.match((await prepare(path)).content[0].text,/changed/)
    assert.deepEqual(readdirSync(join(dir,'images')),[])
    writeFileSync(join(scratch,'selected.preview'),'selected')
    writeFileSync(join(scratch,'unselected'),'private')
    const copy = JSON.parse((await prepare(path)).content[0].text)
    assert.deepEqual(readdirSync(join(dir,'images')),[basename(copy.path)])
    writeFileSync(join(scratch,'selected.preview'),'changed')
    assert.equal(readFileSync(join(dir,'images',basename(copy.path)),'utf8'),'selected')
    const other = await privateTools(root,{})
    try {
      const retry = await invoke(other)
      assert.equal((await retry(path)).isError,true)
      assert.equal((await retry(join(scratch,'selected.preview'))).isError,true)
      assert.equal((await retry(copy.path)).isError,true)
    } finally { await other.close() }
  } finally { await tools.close() }
  assert.ok(!existsSync(dir))
})
