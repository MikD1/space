import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ModelSettings, Result, Snapshot } from '../shared/api.ts'
import type { AgentModel, ModelChoice } from '../shared/models.ts'
import { settings } from '../server/files.ts'
import { Workspace } from '../server/workspace.ts'

const models:AgentModel[] = [
  {model:'first',displayName:'First model',isDefault:true,defaultEffort:'medium',efforts:['medium','high']},
  {model:'second',displayName:'Second model',isDefault:false,defaultEffort:'low',efforts:['low']}
]
const medium = {model:'first',effort:'medium'}
const high = {model:'first',effort:'high'}
const low = {model:'second',effort:'low'}

function setup(t:TestContext, initial?:string) {
  const root = mkdtempSync(join(tmpdir(),'space-settings-'))
  t.after(() => rmSync(root,{recursive:true,force:true}))
  mkdirSync(join(root,'Inbox'))
  if (initial !== undefined) {
    mkdirSync(join(root,'.space'))
    writeFileSync(join(root,settings),initial)
  }
  const app = new Workspace(root)
  app.models = models
  const run = (action:string,args:object={},window='first') => app.execute(action,args,randomUUID(),{window})
  const read = () => run('modelSettings') as ModelSettings & {models:AgentModel[]}
  const snapshot = () => run('snapshot') as Snapshot
  const change = (action:string,args:object) => {
    const result = run(action,args) as Result
    assert.ok('change' in result)
    return result.change
  }
  const select = (scope:'chat'|'overlay',choice:ModelChoice|null) =>
    change('setModel',{scope,choice,base:read().base})
  return {root,app,run,read,snapshot,change,select}
}

test('model settings validate the catalog and revision and only expose the two defaults', t => {
  const existing = {icons:{Inbox:'Book'},theme:'paper',codex:{extra:'preserve'}}
  const w = setup(t,JSON.stringify(existing))
  const first = w.read()
  assert.deepEqual(first.models,models)
  assert.equal(first.chat,undefined)
  assert.ok(!JSON.stringify(first).includes('preserve'))
  const args = {scope:'chat',choice:medium,base:first.base}
  for (const choice of [{model:'missing',effort:'low'},{model:'second',effort:'high'}])
    assert.throws(() => w.run('setModel',{...args,choice}),/unavailable/)
  assert.throws(() => w.run('setModel',{...args,choice:{...low,provider:'other'}}),/Invalid arguments/)
  assert.throws(() => w.run('setModel',{...args,scope:'other'}),/Invalid arguments/)
  assert.equal(w.snapshot().history.length,0)
  const row = w.change('setModel',args)
  assert.equal(row.action,'setModel')
  assert.deepEqual(row.paths,[settings])
  const detail = w.app.execute('detail',{id:row.id},undefined,{window:'first',assignment:'agent'})
  assert.doesNotMatch(JSON.stringify(detail),/preserve|paper/)
  assert.match(JSON.stringify(detail),/medium/)
  assert.throws(() => w.run('setModel',{...args,choice:low},'second'),/Stale revision/)
  w.select('overlay',low)
  assert.deepEqual(w.snapshot().codex,{chat:medium,overlay:low,base:w.read().base})
  assert.deepEqual(JSON.parse(String(w.app.store.read(settings))),
    {...existing,codex:{...existing.codex,chat:medium,overlay:low}})
  assert.throws(() => w.run('read',{path:settings}),/Protected/)
  const reopened = new Workspace(w.root)
  const saved = reopened.execute('modelSettings',{},undefined,{window:'second'}) as ModelSettings & {models:AgentModel[]}
  assert.deepEqual(saved,{chat:medium,overlay:low,base:w.read().base,models:[]})
  w.select('chat',null)
  assert.equal(w.read().chat,undefined)
  assert.deepEqual(w.read().overlay,low)
})

test('undo and redo of the first default and later icon edits preserve independent settings',t => {
  const w = setup(t)
  assert.equal(w.read().base,'absent')
  const chat = w.select('chat',medium)
  const icon = w.change('icon',{path:'Inbox',icon:'Book'})
  w.select('overlay',low)
  w.change('undo',{id:chat.id})
  assert.equal(w.read().chat,undefined)
  assert.deepEqual(w.read().overlay,low)
  assert.equal(w.snapshot().icons.Inbox,'Book')
  w.change('redo',{id:chat.id})
  assert.deepEqual(w.read().chat,medium)
  w.change('undo',{id:icon.id})
  assert.deepEqual(w.snapshot().icons,{})
  assert.deepEqual(w.read().chat,medium)
  w.change('redo',{id:icon.id})
  const move = w.change('move',{path:'Inbox',base:'dir',to:'Trip'})
  assert.deepEqual(w.snapshot().icons,{Trip:'Book'})
  w.select('chat',high)
  w.change('undo',{id:move.id})
  assert.deepEqual(w.snapshot().icons,{Inbox:'Book'})
  assert.deepEqual(w.read().chat,high)
  const deletion = w.run('delete',{path:'Inbox',base:'dir'}) as Result
  assert.ok('token' in deletion)
  const removed = w.change('confirm',{token:deletion.token})
  assert.deepEqual(w.snapshot().icons,{})
  w.select('overlay',medium)
  w.change('undo',{id:removed.id})
  assert.deepEqual(w.snapshot().icons,{Inbox:'Book'})
  assert.deepEqual(w.read().overlay,medium)
  assert.deepEqual(w.read().chat,high)
})

test('undo never combines an earlier model with a later reasoning level',t => {
  const w = setup(t)
  w.select('chat',low)
  const chat = w.select('chat',medium)
  w.select('chat',high)
  w.change('undo',{id:chat.id})
  assert.equal(w.snapshot().history.find(row => row.id === chat.id)?.state,'Kept')
  assert.deepEqual(w.read().chat,high)
})

test('malformed settings do not leak content, replace data or prevent local use',t => {
  const w = setup(t)
  for (const damaged of ['{ private',JSON.stringify({codex:{chat:{model:'private'}}}),
    Buffer.from([123,34,120,34,58,34,255,34,125])]) {
    writeFileSync(join(w.root,settings),damaged)
    const {codex,tree} = w.snapshot()
    assert.match(codex!.error!,/settings.json/)
    assert.ok(!JSON.stringify(w.read()).includes('private'))
    assert.ok(tree.some(item => item.path === 'Inbox'))
    assert.throws(() => w.select('chat',high),/settings.json/)
    assert.deepEqual(w.app.store.read(settings),Buffer.from(damaged))
  }
})

test('a malformed choice leaves the other mode readable, editable and reversible',t => {
  for (const invalidScope of ['chat','overlay'] as const) {
    const scope = invalidScope === 'chat' ? 'overlay' : 'chat'
    const broken = {model:'private'}
    const w = setup(t,JSON.stringify({codex:{[invalidScope]:broken,[scope]:medium}}))
    assert.equal(w.read().invalidScope,invalidScope)
    assert.deepEqual(w.read()[scope],medium)
    assert.equal(w.read()[invalidScope],undefined)
    assert.throws(() => w.select(invalidScope,high),/settings.json/)
    const changed = w.select(scope,low)
    assert.deepEqual(w.read()[scope],low)
    w.change('icon',{path:'Inbox',icon:'Book'})
    w.change('undo',{id:changed.id})
    assert.deepEqual(w.read()[scope],medium)
    assert.deepEqual(JSON.parse(String(w.app.store.read(settings))).codex[invalidScope],broken)
  }
})
