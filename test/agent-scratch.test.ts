import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import test, { type TestContext } from 'node:test'
import type { Turn } from '../server/driver.ts'
import { start } from '../server/http.ts'
import { privateTools } from '../server/mcp.ts'
import { rev } from '../server/store.ts'
import type { FileRef } from '../shared/api.ts'
import { controller, helpers, local } from './control.ts'

// Drive the same private socket used by a real CLI. The runtime alone knows
// the host path behind /scratch, including for actions nested in a batch.
async function runtime(t:TestContext,turn:Turn) {
  const tools = await privateTools(turn.root,{})
  const directory = dirname(tools.path)
  t.after(async () => {if (existsSync(directory)) await tools.close()})
  tools.activate(turn,'main')
  const socket = connect(tools.path)
  await once(socket,'connect')
  const replies = createInterface({input:socket})[Symbol.asyncIterator]()
  let id = 0
  async function invoke(name:string,args:object,threadId='main') {
    const params = {name,arguments:args,_meta:{threadId}}
    socket.write(JSON.stringify({id:++id,method:'tools/call',params})+'\n')
    const {result} = JSON.parse((await replies.next()).value!)
    const text = result.content[0].text
    if (result.isError) throw Error(text)
    return JSON.parse(text)
  }
  const space = (action:string,args:object,op?:string,thread?:string) =>
    invoke('space',{action,argsJson:JSON.stringify(args),op},thread)
  const stat = async (path:string):Promise<FileRef> => (await space('stat',{path})).ref
  const script = async (script:string) => {
    const result = await invoke('run_script',{script})
    assert.equal(result.code,0,result.stderr)
  }
  return {directory,invoke,space,stat,script,close:tools.close}
}

const first = 'Incoming/one.raw', second = 'Incoming/two.raw'
const originals = {[first]:Buffer.from([16]),[second]:Buffer.from([192])}
const path = 'Reports/Scans.pdf'
const output = '/scratch/Scans.pdf'
const clear = (turn:Turn,items:FileRef[],op:string,results:string[] = []) =>
  turn.call({action:'cleanupIncoming',args:{items,results},requested:true,op}) as Promise<{status:string}[]>

// Each scan is one grayscale pixel. Produce a complete two-page PDF without
// network access or packages installed into the script environment.
const assemble = String.raw`python3 - <<'PY'
from pathlib import Path
objects = [
  b'<< /Type /Catalog /Pages 2 0 R >>',
  b'<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>'
]
for i in [5,6]:
  objects.append(b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 30 30] /Resources << >> /Contents %d 0 R >>' % i)
for name in ['one','two']:
  pixel = Path('Incoming/'+name+'.raw').read_bytes()
  Path('/scratch/'+name+'.thumb').write_bytes(pixel)
  image = b'q 30 0 0 30 0 0 cm BI /W 1 /H 1 /BPC 8 /CS /G ID '+pixel+b' EI Q'
  objects.append(b'<< /Length %d >>\nstream\n' % len(image)+image+b'\nendstream')
pdf = b'%PDF-1.4\n'
xref = b'xref\n0 7\n0000000000 65535 f \n'
for i,obj in enumerate(objects,1):
  xref += b'%010d 00000 n \n' % len(pdf)
  pdf += b'%d 0 obj\n' % i + obj + b'\nendobj\n'
pdf += xref + b'trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n%d\n' % len(pdf) + b'%%EOF\n'
Path('/scratch/Scans.pdf').write_bytes(pdf)
PY`

test('only the main agent can save selected script results, replace in place and replay after scratch expires',async t => {
  const {send,control,app,root,job,agent} = await local(t,originals)
  await send('scans')
  const current = await runtime(t,control.turn)
  const {stat,space,script,invoke,directory} = current
  const inputs = [await stat(first),await stat(second)]
  await script(assemble)
  const from = await stat(output)
  await script('echo "Page order checked" > /scratch/check.txt')
  const summary = await stat('/scratch/check.txt')
  assert.equal((await space('document',summary)).text,'Page order checked\n')
  await script('rm /scratch/check.txt')
  const bytes = Buffer.from((await space('read',{...from,as:'bytes'})).base64,'base64')
  assert.equal(rev(bytes),from.rev)
  const {getDocument} = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = getDocument({data:new Uint8Array(bytes),verbosity:0})
  try { assert.equal((await task.promise).numPages,2) }
  finally { await task.destroy() }
  await space('processed',from)
  const inventory = {folder:'/scratch',inventory:true,limit:2}
  const page = await space('files',inventory)
  const rest = await space('files',{...inventory,cursor:page.next})
  assert.equal(page.total,3)
  assert.deepEqual([...page.items,...rest.items].filter(item=>item.processed).map(item=>item.path),[output])
  const args = {path,from,inputs}
  await assert.rejects(space('create',args,'child','child'),/main thread/)
  await assert.rejects(space('create',{path,from},'missing'),/Invalid arguments/)
  await assert.rejects(space('create',{...args,scratchRoot:root},'forged'))
  await assert.rejects(space('create',{path,from:inputs[0],inputs},'extra'),/Invalid arguments/)
  const results = await space('batch',{items:[
    {action:'create',args,op:'one',requested:true},
    {action:'create',args:{path,from:{text:'collision'}},op:'two'}
  ]})
  assert.match(results[1].error,/Name already taken/)
  const saved = results[0].result
  assert.equal(saved.rev,from.rev)
  assert.deepEqual((await job('scans')).unsolicited,[])
  assert.deepEqual(readFileSync(join(root,path)),bytes)
  const target = await stat(path)
  assert.equal((await invoke('exec_command',{
    cmd:'cat Reports/Scans.pdf > /scratch/updated.pdf && echo "% verified" >> /scratch/updated.pdf',
    yield_time_ms:5000
  })).code,0)
  const updated = await stat('/scratch/updated.pdf')
  const replacement = {...target,from:updated,inputs:[...inputs,target]}
  const change = await space('replace',replacement,'three')
  assert.equal(change.rev,updated.rev)
  const expected = readFileSync(join(root,path))
  assert.equal(rev(expected),updated.rev)
  const {attempt} = await job('scans')
  await agent({action:'stop',id:'scans',attempt})
  await current.close()
  assert.ok(!existsSync(directory))
  await agent({action:'retry',id:'scans',attempt})
  assert.doesNotMatch(control.turn.prompt,/\/scratch\/|Incoming\//)
  const next = await runtime(t,control.turn)
  await assert.rejects(next.stat(output))
  await assert.rejects(next.stat(join(directory,'scratch','Scans.pdf')))
  await assert.rejects(next.space('create',{...args,path:'Another.pdf',inputs:[]},'missing-source'))
  assert.equal((await next.space('replace',replacement,'three')).change.id,change.change.id)
  await assert.rejects(next.space('replace',{...replacement,inputs:[]},'three'),/Operation ID/)
  const same = {...replacement,from:{...updated,path:'/scratch/rebuilt.pdf'}}
  assert.equal((await next.space('replace',same,'three')).change.id,change.change.id)
  assert.equal((await next.space('replace',same,'other')).change.id,change.change.id)
  for (const item of inputs) await next.space('processed',item)
  assert.deepEqual((await clear(control.turn,inputs,'clear',[path])).map(item=>item.status),['removed','removed'])
  await next.space('undo',{id:change.change.id},'undo')
  assert.deepEqual(readFileSync(join(root,path)),bytes)
  assert.equal((await next.space('replace',replacement,'three')).change.state,'Undone')
  await next.space('redo',{id:change.change.id},'redo')
  assert.deepEqual(readFileSync(join(root,path)),expected)
  const {store} = app.workspace
  assert.doesNotMatch(store.git(['log','--format=%B','--all']).toString(),/\/scratch\/|Incoming\/|\.thumb/)
  assert.doesNotMatch(store.git(['rev-list','--objects','--all']).toString(),/\.thumb|Incoming\//)
  assert.deepEqual(readdirSync(join(root,'Incoming')),[])
})

test('Stop cancels a streaming save, keeps pending evidence and permits a rebuild with new bytes on Retry',async t => {
  const {send,agent,app,control,root,job} = await local(t,originals)
  await send('rebuild')
  const {turn} = control
  const {attempt} = await job('rebuild')
  const started = Promise.withResolvers<void>()
  const current = await runtime(t,{...turn,call:(request,scratch) => {
    const reply = turn.call(request,scratch)
    if (request.action === 'create') started.resolve()
    return reply
  }})
  const inputs = [await current.stat(first),await current.stat(second)]
  for (const item of inputs) await current.space('processed',item)
  await current.script('head -c 4194304 /dev/zero > /scratch/Scans.pdf')
  const from = await current.stat(output)
  const pending = assert.rejects(current.space('create',{path,from,inputs},'before'))
  await started.promise
  const busy = assert.rejects(clear(turn,inputs,'busy'),/pending save/)
  await agent({action:'stop',id:'rebuild',attempt})
  await Promise.all([pending,busy])
  assert.equal(app.workspace.store.read(path),null)
  assert.deepEqual(readdirSync(current.directory).sort(),['empty','images','scratch','space.sock'])
  await current.close()
  await agent({action:'retry',id:'rebuild',attempt})
  assert.deepEqual(JSON.parse(control.turn.prompt).incoming.pending,[path])
  const retry = await runtime(t,control.turn)
  const blocked = async (op:string) => {
    const replies = await clear(control.turn,inputs,op)
    assert.deepEqual(replies.map(item=>item.status),['unsaved','unsaved'])
    assert.ok(inputs.every(item=>existsSync(join(root,item.path))))
  }
  await blocked('after-stop')
  await retry.script(assemble)
  const rebuilt = await retry.stat(output)
  assert.notEqual(rebuilt.rev,from.rev)
  await retry.space('create',{path:'Other.pdf',from:rebuilt,inputs},'other')
  await blocked('other-path')
  await retry.space('create',{path,from:rebuilt,inputs:[...inputs].reverse()},'after')
  const saved = readFileSync(join(root,path))
  assert.equal(rev(saved),rebuilt.rev)
  writeFileSync(join(root,path),'edited')
  await blocked('edited')
  await assert.rejects(clear(control.turn,inputs,'declared',[path]),/unchanged/)
  writeFileSync(join(root,path),saved)
  app.workspace.hasUnsavedDraft = target => target === path
  await blocked('draft')
  app.workspace.hasUnsavedDraft = () => false
  assert.ok((await clear(control.turn,inputs,'complete',[path])).every(item=>item.status==='removed'))
})

test('a concurrent change to the scratch file, an identical scan or the destination prevents publication',async t => {
  const {send,control,root,put,app} = await local(t,{...originals,[path]:'original'})
  await send('races')
  const {turn} = control
  let intervene:()=>void
  const current = await runtime(t,{...turn,call:(request,scratch) => {
    const reply = turn.call(request,scratch)
    if (request.action === 'replace') intervene()
    return reply
  }})
  const {script,space,stat,directory} = current
  const inputs = [await stat(first),await stat(second)]
  const target = await stat(path)
  await script(assemble)
  const from = await stat(output)
  const replace = (op:string) => space('replace',{...target,from,inputs},op)
  intervene = () => writeFileSync(join(directory,'scratch/Scans.pdf'),'substitution')
  await assert.rejects(replace('scratch'),/changed/)
  assert.equal(String(app.workspace.store.read(path)),'original')
  await script(assemble)
  intervene = () => put(path,'new user content')
  await assert.rejects(replace('destination'),/Stale revision/)
  assert.equal(String(app.workspace.store.read(path)),'new user content')
  put(path,'original')
  intervene = () => {
    put('Incoming/fresh.raw',originals[first])
    renameSync(join(root,'Incoming/fresh.raw'),join(root,first))
  }
  await assert.rejects(replace('scan'),/changed/)
  assert.notEqual((await stat(first)).rev,inputs[0].rev)
  assert.ok(inputs.every(item=>existsSync(join(root,item.path))))
  assert.equal(String(app.workspace.store.read(path)),'original')
  assert.deepEqual(readdirSync(directory).sort(),['empty','images','scratch','space.sock'])
  assert.ok(!app.workspace.history.rows().some(row=>row.assignment==='races'))
})

test('cleanup verifies the latest applied inputs at each destination independently',async t => {
  const third = 'Incoming/three.raw'
  const {send,control,root,put} = await local(t,{...originals,[third]:'third'})
  await send('coverage')
  const {space,stat,script} = await runtime(t,control.turn)
  const a = await stat(first), b = await stat(second), c = await stat(third)
  const items = [a,b,c]
  for (const item of items) await space('processed',item)
  await script(assemble)
  await space('create',{path,from:await stat(output),inputs:[a,b]},'both')
  await space('create',{path:'Third.xyz',from:c},'third')
  await script('cat Incoming/two.raw > /scratch/Scans.pdf')
  const latest = await space('replace',{...await stat(path),from:await stat(output),inputs:[b]},'last')
  put(path,'invalid')
  const failed = await clear(control.turn,items,'broken')
  assert.deepEqual(failed.map(item=>item.status),['unsaved','unsaved','removed'])
  put(path,originals[second])
  assert.equal((await stat(path)).rev,latest.rev)
  const kept = await clear(control.turn,[a,b],'separate',[path])
  assert.deepEqual(kept.map(item=>item.status),['unsaved','removed'])
  assert.deepEqual(readdirSync(join(root,'Incoming')),['one.raw'])
})

test('Retry reconciles a committed PDF with a lost local receipt after service restart',async t => {
  const {send,agent,app,control,root,job} = await local(t,originals)
  const id = 'receipt'
  await send(id)
  const current = await runtime(t,control.turn)
  const inputs = [await current.stat(first),await current.stat(second)]
  await current.script(assemble)
  const args = {path,from:await current.stat(output),inputs}
  for (const item of inputs) await current.space('processed',item)
  const {store} = app.workspace, persist = store.localIncoming.bind(store)
  store.localIncoming = (key,data) => {
    if (data && JSON.parse(data.toString()).saves[0]?.change) throw Error('interrupted')
    return persist(key,data)
  }
  await assert.rejects(current.space('create',args,'result'))
  store.localIncoming = persist
  assert.equal(JSON.parse(store.localIncoming(id)!.toString()).saves[0].change,undefined)
  const {attempt} = await job(id)
  await agent({action:'stop',id,attempt})
  await current.close()
  await app.close()
  const next = controller(), restarted = await start(root,0,next.driver)
  t.after(() => restarted.close())
  const resume = helpers(restarted,()=> 'local')
  await resume.agent({action:'connect'})
  await resume.agent({action:'retry',id,attempt})
  const {incoming,completed} = JSON.parse(next.turn.prompt)
  assert.deepEqual(incoming.pending,[])
  assert.equal(completed.length,1)
  assert.equal(completed[0].state,'Applied')
  const result = await next.turn.call({action:'create',args,op:'result'}) as {rev:string}
  assert.equal(result.rev,args.from.rev)
  assert.ok((await clear(next.turn,inputs,'clear',[path])).every(item=>item.status==='removed'))
  assert.equal(rev(readFileSync(join(root,path))),args.from.rev)
  assert.equal(restarted.workspace.history.rows().filter(row=>row.assignment===id).length,1)
})
