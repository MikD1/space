import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { History, patch } from '../server/history.ts'
import { Store } from '../server/store.ts'
import type { Change, Edit } from '../shared/model.ts'

test('invert only identified spans, keep ambiguous writing', () => {
  assert.equal(patch('- [x] A 📅 2026-01-01', '- [ ] A 📅 2026-01-01', '- [x] A 📅 2026-01-02'), '- [ ] A 📅 2026-01-02')
  assert.equal(patch('Books\nSolaris\n', 'Books\n', 'Books\nSolaris\nReview'), 'Books\nReview')
  assert.equal(patch('Books\nSolaris\n', 'Books\n', 'Books\nSolaris\nSolaris\n'), undefined)
  assert.equal(patch('Chosen', 'Rejected', 'Changed'), undefined)
})

test('interrupted group undo survives restart and skips a separate undo', t => {
  const root = mkdtempSync(join(tmpdir(), 'space-history-'))
  t.after(() => rmSync(root, {force:true, recursive:true}))
  const notes = ['A.md','B.md','C.md','D.md']
  for (const name of notes) writeFileSync(join(root, name), 'Draft\n')
  let store = new Store(root), history = new History(store)
  function commit(edits:Edit[], fields:Partial<Change> = {}) {
    const id = randomUUID()
    store.commit({id, op:id, hash:id, time:new Date().toISOString(), origin:'Codex', assignment:'a',
      action:'save', paths:edits.map(e => e.path), ...fields}, edits)
    assert.equal(history.findOp(id)?.id, id)
    return id
  }
  const ids = notes.map(path => commit([{path, base:store.revision(path), data:Buffer.from('Draft\nSolaris\n')}]))
  function reverse(id:string, redo = false, group?:string) {
    const {edits, kept} = history.inverse(id, redo)
    commit(edits, {inverse:id, action:redo ? 'redo' : 'undo', group, kept})
  }
  reverse(ids[0])
  for (const id of history.members('a',false).slice(0,2)) reverse(id,false,'all')
  store = new Store(root)
  history = new History(store)
  assert.deepEqual(history.members('a',true), ids.slice(2))
  writeFileSync(join(root, notes[3]), 'Draft\nLater\n')
  store.observe()
  for (const id of history.members('a', true)) reverse(id,true,'reapply')
  assert.equal(store.read(notes[3])?.toString(),'Draft\nSolaris\nLater\n')
  assert.equal(store.read(notes[0])?.toString(),'Draft\n')
  assert.equal(history.detail(ids[1])[0].before,'Draft\n')
  writeFileSync(join(root, notes[1]), 'Draft\nSolaris\nSolaris\n')
  store.observe()
  reverse(ids[1])
  assert.equal(history.findOp(ids[1])?.state, 'Kept')
  assert.equal(store.read(notes[1])?.toString(), 'Draft\nSolaris\nSolaris\n')
})
