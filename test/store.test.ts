import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync, symlinkSync, rmSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { Store, rev } from '../server/store.ts'
import type { Change, Edit } from '../shared/model.ts'

function fixture(t: test.TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'space-store-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return {
    root,
    path: (path: string) => join(root, path),
    write: (path: string, value: string) => writeFileSync(join(root, path), value),
    read: (path: string) => readFileSync(join(root, path), 'utf8'),
    git: (...args: string[]) => execFileSync('git', [
      '-c', 'user.name=Tester', '-c', 'user.email=test@localhost', '-c', 'commit.gpgSign=false', ...args,
    ], { cwd: root }).toString().trimEnd(),
  }
}
function change(...paths: string[]): Change {
  return {
    id: randomUUID(), op: randomUUID(), action: 'save', hash: 'fixture',
    origin: 'You', time: new Date().toISOString(), paths,
  }
}
function edit(store: Store, path: string, data: string | null): Edit {
  return { path, base: store.revision(path), data: data === null ? null : Buffer.from(data) }
}
function save(store: Store, path: string, data: string) {
  return store.commit(change(path), [edit(store, path, data)])
}

test('invalid roots fail and nested workspaces preserve their ancestor', t => {
  const { root, path, write, git } = fixture(t)
  write('A.md', 'original')
  assert.throws(() => new Store(path('missing')), /ENOENT/)
  assert.equal(existsSync(path('missing')), false)
  assert.throws(() => new Store(path('A.md')), /Not a workspace directory/)
  git('init', '-q')
  git('add', 'A.md')
  git('commit', '-qm', 'original')
  const head = git('rev-parse', 'HEAD')
  mkdirSync(path('child'))
  const store = new Store(path('child'))
  assert.equal(store.warning, '')
  assert.equal(store.git(['rev-parse', '--show-toplevel']).toString().trim(), path('child'))
  assert.equal(store.git(['log', '--format=%s']).toString().trim(), 'Space baseline')
  assert.equal(git('rev-parse', 'HEAD'), head)
  assert.equal(git('ls-files'), 'A.md')
  assert.ok(existsSync(join(root, 'child/.git')))
})

test('baseline, storage boundaries, literal paths, exclusions and symlinks', t => {
  const { root, path, write, git } = fixture(t)
  write('.gitignore', 'private\n')
  write('private', 'secret')
  write('أ "День" [1].md', 'old\r\n')
  mkdirSync(path('.space'))
  write('.space/tabs.md', 'tabs')
  symlinkSync(tmpdir(), path('alias'))
  const store = new Store(root)
  assert.equal(store.warning, '')
  assert.equal(git('ls-files', '-z'), '.gitignore\0أ "День" [1].md\0')
  assert.equal(store.revision('أ "День" [1].md'), rev(Buffer.from('old\r\n')))
  assert.throws(() => save(store, 'private', 'replacement'), /ignored by .gitignore/)
  for (const p of ['../test', '/etc', '.git/config', '.GIT/HEAD', '.space/pending/write.md', '.space/tabs.md', 'alias/child']) {
    assert.throws(() => store.read(p))
    assert.throws(() => save(store, p, 'bad'))
  }
  save(store, 'أ "День" [1].md', 'updated')
  assert.equal(git('status', '--porcelain'), '?? alias')
  assert.ok(!store.tree().some(e => /changes|pending|tabs.md|alias/.test(e.path)))
})

test('stale target, blocked metadata and invalid directory deletion have no effect', t => {
  const { root, write, read, git, path } = fixture(t)
  write('.gitignore', '/.space/changes/\n')
  mkdirSync(path('folder'))
  write('folder/A.md', 'start')
  const store = new Store(root)
  assert.throws(() => save(store, 'folder/A.md', 'next'), /ignored by .gitignore:1/)
  assert.equal(read('folder/A.md'), 'start')
  assert.equal(git('rev-list', '--count', 'HEAD'), '1')
  write('.gitignore', '')
  const stale = edit(store, 'folder/A.md', 'replacement')
  write('folder/A.md', 'external')
  assert.throws(() => store.commit(change('folder/A.md'), [stale]), /Stale revision/)
  assert.throws(() => store.commit(change('folder'), [edit(store, 'folder', null)]), /contents changed/)
  assert.equal(read('folder/A.md'), 'external')
  assert.equal(git('rev-list', '--count', 'HEAD'), '1')
})

test('starting versions are separate, staged work is preserved and external edits are recorded only once', t => {
  const { root, write, read, git } = fixture(t)
  git('init', '-q')
  write('A.md', 'existing version')
  git('add', 'A.md')
  git('commit', '-qm', 'original history')
  write('A.md', 'uncommitted')
  write('B.md', 'staged')
  git('add', 'B.md')
  write('B.md', 'unstaged')
  const store = new Store(root)
  assert.throws(() => save(store, 'B.md', 'replacement'), /Staged changes/)
  save(store, 'A.md', 'new')
  assert.equal(git('log', '--format=%s').split('\n').slice(1).join('\n'), 'Space external\noriginal history')
  assert.equal(git('show', 'HEAD^:A.md'), 'uncommitted')
  assert.equal(git('show', ':B.md'), 'staged')
  assert.equal(read('B.md'), 'unstaged')
  store.observe()
  assert.equal(git('rev-list', '--count', 'HEAD'), '3')
  write('A.md', 'outside')
  assert.equal(store.observe(), true)
  assert.equal(store.observe(), false)
  assert.equal(git('show', 'HEAD:A.md'), 'outside')
  assert.equal(git('rev-list', '--count', 'HEAD'), '4')
  git('commit', '-qm', 'user commit')
  assert.throws(() => save(store, 'A.md', 'next'), /tip changed/)
  assert.equal(store.observe(), true)
  assert.equal(git('rev-list', '--count', 'HEAD'), '5')
  git('checkout', '--detach', '-q')
  const detached = new Store(root)
  assert.match(detached.warning, /branch/)
  assert.equal(detached.read('A.md')?.toString(), 'outside')
  assert.throws(() => save(detached, 'A.md', 'next'), /branch/)
})

for (const point of ['after-first', 'after-ref']) {
  for (const external of [false, true]) {
    test('recover ' + point + (external ? ' with outside edit' : ''), t => {
      const { root, write, path, read, git } = fixture(t)
      write('A.md', 'old')
      write('B.md', 'first')
      const store = new Store(root, phase => { if (phase === point) throw Error('crash') })
      write('other.md', 'staged')
      git('add', 'other.md')
      const record = change('A.md', 'B.md')
      assert.throws(() => store.commit(record, [edit(store, 'A.md', 'new'), edit(store, 'B.md', 'second')]), /crash/)
      assert.equal(read('A.md'), 'new')
      assert.equal(existsSync(path('.space/pending/write.md')), true)
      if (external) write('A.md', 'outside')
      const recovered = new Store(root)
      const committed = point === 'after-ref'
      assert.equal(read('A.md'), external ? 'outside' : committed ? 'new' : 'old')
      assert.equal(read('B.md'), committed ? 'second' : 'first')
      assert.equal(git('show', ':A.md'), committed ? 'new' : 'old')
      assert.equal(git('show', ':B.md'), committed ? 'second' : 'first')
      assert.equal(git('show', ':other.md'), 'staged')
      assert.equal(git('diff', '--cached', '--name-only'), 'other.md')
      assert.equal(git('rev-list', '--count', 'HEAD'), committed ? '2' : '1')
      assert.equal(existsSync(path('.space/changes/' + record.id + '.md')), committed)
      assert.equal(existsSync(path('.space/pending/write.md')), external)
      if (external) {
        assert.match(recovered.warning, /Recovery conflict at A.md/)
        assert.throws(() => save(recovered, 'B.md', 'unsafe'), /Recovery conflict/)
        write('A.md', committed ? 'new' : 'old')
        assert.equal(new Store(root).warning, '')
      } else assert.equal(recovered.warning, '')
      assert.equal(existsSync(path('.space/pending/write.md')), false)
    })
  }
}

test('persist empty directory changes and capture an outside deletion', t => {
  const { root, git, path, write } = fixture(t)
  write('A.md', 'keep')
  const store = new Store(root)
  const record = change('folder', 'folder/child')
  store.commit(record, record.paths.map(path => ({ path, base: 'absent', data: 'dir' })))
  assert.deepEqual(JSON.parse(git('show', 'HEAD:.space/changes/' + record.id + '.md')).dirsAfter, record.paths)
  store.commit(change(...record.paths), record.paths.map(path => edit(store, path, null)))
  assert.equal(existsSync(path('folder')), false)
  unlinkSync(path('A.md'))
  assert.equal(store.observe(), true)
  assert.equal(git('log', '-1', '--format=%s'), 'Space external')
  assert.equal(git('status', '--porcelain'), '')
})

test('preserve intervening staging after the ref advances', t => {
  const { root, git, write } = fixture(t)
  write('A.md', 'old')
  const store = new Store(root, point => {
    if (point === 'after-ref') {
      write('A.md', 'outside')
      git('add', 'A.md')
    }
  })
  assert.throws(() => save(store, 'A.md', 'next'), /Intervening staging/)
  assert.equal(git('show', ':A.md'), 'outside')
  assert.equal(git('show', 'HEAD:A.md'), 'next')
  assert.match(new Store(root).warning, /Intervening staging/)
})

test('reject Git internals, aliases to them and bare repositories before initializing', t => {
  const { root, path, git } = fixture(t)
  git('init', '-q')
  symlinkSync(path('.git/info'), path('alias'))
  for (const dir of ['.git', '.git/info', 'alias']) {
    assert.throws(() => new Store(path(dir)), /Protected workspace root/)
    assert.equal(existsSync(path(dir + '/.git')), false)
  }
  git('init', '-q', '--bare', join(root, 'bare.git'))
  assert.throws(() => new Store(path('bare.git')), /bare repository/)
  assert.equal(existsSync(path('bare.git/.git')), false)
})

test('temporary Git locks postpone rather than discard an observed version', t => {
  const { root, path, write, git } = fixture(t)
  write('A.md', 'original')
  const store = new Store(root)
  write('.git/index.lock', '')
  write('A.md', 'external')
  assert.equal(store.observe(), true)
  assert.match(store.warning, /locked/)
  assert.equal(git('rev-list', '--count', 'HEAD'), '1')
  unlinkSync(path('.git/index.lock'))
  assert.equal(store.observe(), true)
  assert.equal(store.warning, '')
  assert.equal(git('show', 'HEAD:A.md'), 'external')
  assert.equal(git('rev-list', '--count', 'HEAD'), '2')
  assert.equal(store.observe(), false)
})

test('unresolved index conflicts keep reads available and block writes', t => {
  const { root, write, git } = fixture(t)
  write('A.md', 'original')
  const store = new Store(root)
  const branch = git('branch', '--show-current')
  git('switch', '-qc', 'left')
  write('A.md', 'left')
  git('commit', '-qam', 'left')
  git('switch', '-q', branch)
  write('A.md', 'right')
  git('commit', '-qam', 'right')
  assert.throws(() => git('merge', 'left'))
  store.observe()
  const conflict = git('ls-files', '-u')
  assert.ok(conflict)
  assert.throws(() => save(store, 'B.md', 'unsafe'), /conflict at A.md/)
  assert.equal(git('ls-files', '-u'), conflict)
  assert.match(String(store.read('A.md')), /right/)
})
