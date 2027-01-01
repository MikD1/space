import { spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import {
  accessSync, closeSync, constants, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, type BigIntStats,
  linkSync, readFileSync, readSync, readdirSync, realpathSync, renameSync, rmdirSync, unlinkSync,
  writeFileSync, chmodSync,
} from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { z } from 'zod'
import { csvLimit, csvPath } from '../shared/csv.ts'
import { incoming } from '../shared/incoming.ts'
import { ordinaryViewFile } from '../shared/view-files.ts'
import type { Change, Edit, Entry, Move } from '../shared/model.ts'
import { changeMessage, readRecord } from './change-record.ts'
import type { CompletedAssignment } from './completion.ts'
import { inputRevision, openInput, openParent, recheckInput, scanFile } from './input-file.ts'

const pending = '.space/pending/write.json'
const writing = '.space/pending/draft.json'
export const gitOutputLimit = 256 * 1024 * 1024
const interval = 5 * 60_000
const absent = 'absent'
const directory = 'dir'
const tabs = '.space/tabs.json'
const excludes = ['/.space/pending/', '/' + tabs, '/Incoming/']
const privateFile = /^\.space\/(pending|tabs\.json)(\/|$)/
type State = string // "absent", "dir" or the Git mode and blob id
type Row = { path: string, before: State, after: State, installed?:string }
export type InitialCheckpoint = { id: string, data: Buffer }
// The caller keeps the source descriptor open through publication. Reversals
// use only the already verified Git blob, even after the input is gone.
type FileSource = {fd:number, rev?:string, verify:()=>void}
export type StoredEdit = Edit | {path:string, base:string, data:FileSource} |
  {path:string, base:string, data:{blob:string} | null, wholeFile:true}
type Journal = {
  op: string, id: string, branch: string, old: string, candidate: string, rows: Row[]
  checkpoint?: { id: string, rev: string }
  historyOnly?: boolean
}
type Listing = Map<string, State>

const key = z.string().min(1).max(160)
const revision = z.string().regex(/^[a-f0-9]{64}$/)
const draftRecord = z.strictObject({
  path: z.string().min(1).max(4096), branch: z.string(), anchor: z.string().regex(/^[a-f0-9]{40,64}$/),
  original: z.string().regex(/^100(644|755) [a-f0-9]{40,64}$/), base: revision, rev: revision, text: z.string(),
  id: z.uuid(), writer: key, deadline: z.int(), op: key, hash: key
})
type Draft = z.infer<typeof draftRecord>

function draftFile(path: string) {
  return '.space/pending/draft-' + rev(Buffer.from(path)) + '.json'
}

function checkDraft(path: string, text: string) {
  ordinary(path)
  permanent(path)
  const editable = csvPath(path) ? Buffer.byteLength(text) <= csvLimit : /\.md$/i.test(path) && !/\.view\.md$/i.test(path)
  check(path.isWellFormed() && editable
    && !/^\.space\/(chats|assignments|settings\.json|views)(\/|$)/i.test(path)
    && text.isWellFormed() && !text.includes('\0'), 'Invalid draft: ' + path)
}

const stat = (p: string) => lstatSync(p, { throwIfNoEntry: false })
const fileKey = (s:BigIntStats) => [s.dev, s.ino, s.ctimeNs, s.mtimeNs, s.size].join('/')
// Adding the file changes its parent's ctime. Directory identity must survive that.
const installation = (s:BigIntStats) => s.isDirectory() ? [s.dev,s.ino,s.birthtimeNs].join('/') : fileKey(s)
const message = (e: unknown) => e instanceof Error ? e.message : String(e)
const blob = (s: State) => s.startsWith('100')
const oid = (s: State) => s.split(' ')[1] ?? s
const tracked = (s: State) => blob(s) ? s : absent
const records = (buf: Buffer) => buf.toString().split('\0').filter(Boolean)
const json = (obj: unknown) => Buffer.from(JSON.stringify(obj, null, 2) + '\n')

export function rev(data: Edit['data']) {
  return Buffer.isBuffer(data) ? createHash('sha256').update(data).digest('hex') : data ?? absent
}

function check(condition: unknown, why: string): asserts condition {
  if (!condition) throw new Error(why)
}

function prefix(fd:number, length:number) {
  const buffer = Buffer.alloc(length)
  let offset = 0
  while (offset < length) {
    const count = readSync(fd,buffer,offset,length-offset,null)
    if (!count) break
    offset += count
  }
  return buffer.subarray(0,offset)
}

function hashes(fd:number,size:bigint,algorithm:string) {
  const content = createHash('sha256')
  const git = createHash(algorithm).update('blob ' + size + '\0')
  scanFile(fd,Number(size),bytes => {
    content.update(bytes)
    git.update(bytes)
  })
  return {rev:content.digest('hex'), blob:git.digest('hex')}
}

function ordinary(path: string) {
  const lower = path.toLowerCase()
  check(!(lower.startsWith('.space/') && !path.startsWith('.space/'))
    && !(/^\.space\/(chats|assignments|settings\.json)(\/|$)/.test(lower) &&
      !/^\.space\/(chats|assignments|settings\.json)(\/|$)/.test(path))
    && !privateFile.test(lower), 'Protected workspace record')
}

function permanent(path:string) {
  check(!incoming(path), 'Incoming is temporary. Ordinary workspace edits are unavailable there.')
}

function flushDir(path: string) {
  const fd = openSync(path, constants.O_DIRECTORY | constants.O_RDONLY)
  try { fsyncSync(fd) } finally { closeSync(fd) }
}

// Each Space write is synchronous. The branch is published only after the
// candidate and its recovery record exist and the live paths compare equal.
export class Store {
  root: string
  warning = ''
  private branch = ''
  private tip = ''
  private zero = ''
  private fault?: (point: string) => void
  private observed: {files:Map<string,string>, skipped:string[]}
  private cache = new Map<string, { key: string, rev: string, state: State, size:number, mtimeMs:number }>()
  private incomingConflict = ''
  private blocked = false
  private drafts = new Map<string,Draft>()
  private cadence = new Map<string,Pick<Draft,'writer'|'deadline'|'op'>>()
  private writers = new Map<string,number>()
  private now: () => number

  constructor(root: string, fault?: (point: string) => void, now = Date.now) {
    check(root?.trim(), 'Supply an existing workspace path')
    this.root = realpathSync(resolve(root))
    check(stat(this.root)?.isDirectory(), 'Not a workspace directory: ' + root)
    check(!/\/(?:\.git|\.space\/pending)(?:\/|$)/i.test(this.root), 'Protected workspace root: ' + root)
    check(!(stat(join(this.root, 'HEAD')) && stat(join(this.root, 'objects')) && stat(join(this.root, 'refs'))),
      'Cannot use a bare repository as a workspace: ' + root)
    this.fault = fault
    this.now = now
    accessSync(this.root, constants.R_OK | constants.W_OK | constants.X_OK)
    const git = stat(join(this.root, '.git'))
    check(!git || git.isDirectory(), 'Expected a repository directory at ' + this.root + '/.git')
    if (!git) this.git(['init', '-q'])
    check(this.text(['rev-parse', '--show-toplevel']) === this.root, 'Invalid workspace repository: ' + root)
    this.zero = '0'.repeat(this.text(['hash-object', '--stdin']).length)
    this.branch = this.symbolic()
    this.tip = this.head()
    try {
      check(this.branch.startsWith('refs/heads/'), 'Check out a branch to enable writing')
      this.initialize()
      this.recover()
      this.recoverDrafts()
      if (!this.tip) this.capture('Space baseline', this.eligible(), true)
      this.warning = this.incomingWarning()
    } catch (e) {
      this.block(e)
    }
    this.observed = this.inventory()
  }

  private block(e: unknown) {
    this.warning = message(e)
    this.blocked = true
  }

  private run(args: string[], input?: string | Buffer, index?: string, allowOne = false,
    stream?: {source?:number, target?:number}): Buffer {
    const env: NodeJS.ProcessEnv = {
      PATH: process.env.PATH, HOME: process.env.HOME, LANG: 'C',
      GIT_DIR: join(this.root, '.git'), GIT_WORK_TREE: this.root,
      GIT_LITERAL_PATHSPECS: '1', GIT_OPTIONAL_LOCKS: '0', GIT_NO_REPLACE_OBJECTS: '1',
      GIT_AUTHOR_NAME: 'Space', GIT_AUTHOR_EMAIL: 'space@localhost',
      GIT_COMMITTER_NAME: 'Space', GIT_COMMITTER_EMAIL: 'space@localhost',
    }
    if (args[0] === 'check-ignore') delete env.GIT_LITERAL_PATHSPECS
    if (index) env.GIT_INDEX_FILE = index
    const result = spawnSync('git', [
      '-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false',
      '-c', 'i18n.commitEncoding=UTF-8', '-c', 'i18n.logOutputEncoding=UTF-8',
      '-c', 'core.splitIndex=false', '-c', 'commit.gpgSign=false', '-c', 'core.bigFileThreshold=1m', ...args,
    ], { cwd: this.root, env, input, maxBuffer: gitOutputLimit,
      stdio:[stream?.source ?? 'pipe', stream?.target ?? 'pipe', 'pipe'] })
    if (result.error) throw result.error
    check(result.status === 0 || (allowOne && result.status === 1), result.stderr.toString().trim() || 'Git ' + args[0] + ' failed')
    return result.stdout ?? Buffer.alloc(0)
  }

  git(args: string[]) { return this.run(args) }
  private text(args: string[]) { return this.git(args).toString().trim() }
  private symbolic() { return this.run(['symbolic-ref', '-q', 'HEAD'], '', undefined, true).toString().trim() }
  private head() { return this.run(['rev-parse', '--verify', '--quiet', 'HEAD'], '', undefined, true).toString().trim() }

  private initialize() {
    // Refuse to repurpose a versioned file as local recovery storage.
    check(!this.git(['ls-files', '-z', '--', '.space/pending', tabs]).length,
      'Local tabs or recovery data already tracked in Git. Resolve before writing.')
    const info = join(this.root, '.git/info')
    if (!stat(info)) mkdirSync(info)
    check(stat(info)?.isDirectory(), 'Invalid .git/info')
    const exclude = join(info, 'exclude')
    const existing = stat(exclude)
    check(!existing || (existing.isFile() && existing.nlink === 1), 'Invalid .git/info/exclude')
    const lines = existing ? readFileSync(exclude, 'utf8').split(/\r?\n/) : []
    const missing = excludes.filter(line => !lines.includes(line))
    if (missing.length) writeFileSync(exclude, '\n' + missing.join('\n') + '\n', { flag: 'a', flush: true })
    for (const dir of ['.space', '.space/pending']) {
      const file = this.file(dir)
      if (!stat(file)) mkdirSync(file)
      check(stat(file)?.isDirectory(), 'Expected directory at ' + dir)
    }
    const root = join(this.root,'Incoming')
    if (!stat(root) && !this.trackedIncoming()) mkdirSync(root)
  }

  private trackedIncoming() {
    return !!this.git(['ls-files','-z','--','Incoming']).length ||
      !!this.tip && !!this.git(['ls-tree','-z',this.tip,'--','Incoming']).length
  }

  // Capture always omits this subtree. Permanent cleanup additionally requires
  // the live index, HEAD and ignore rules to agree that it is temporary.
  checkIncoming() {
    this.checkBranch()
    this.verifyIncoming()
  }

  private verifyIncoming() {
    check(!this.trackedIncoming(), 'Incoming is tracked or staged in Git. Resolve the conflict before cleanup.')
    const root = stat(join(this.root,'Incoming'))
    check(!root || root.isDirectory(), 'Incoming must be a real directory. Resolve the conflict before cleanup.')
    check(this.exclusions([root ? 'Incoming' : 'Incoming/']).size,
      'Git does not exclude Incoming. Check .gitignore and .git/info/exclude before cleanup.')
  }

  private incomingWarning() {
    try { this.verifyIncoming(); this.incomingConflict = '' }
    catch (error) { this.incomingConflict = message(error) }
    return this.incomingConflict
  }

  // Reject aliases and links at every component, including missing targets
  // below an existing link. Internal paths use the same physical checks.
  private file(path: string) {
    let file = this.root
    const parts = path.split('/')
    for (const [i, part] of parts.entries()) {
      check(part && part !== '.' && part !== '..' && part.toLowerCase() !== '.git'
        && !/[\\\x00-\x1f]/.test(part), 'Invalid workspace path: ' + path)
      file = join(file, part)
      const entry = stat(file)
      check(!entry || entry.isDirectory() || (i === parts.length - 1 && entry.isFile() && entry.nlink === 1),
        'Unsafe workspace path: ' + path)
    }
    return file
  }

  private contents(path: string, limit?: number) {
    const file = this.file(path)
    const entry = stat(file)
    if (!entry) return null
    if (entry.isDirectory()) return directory
    const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      return limit === undefined ? readFileSync(fd) : prefix(fd,Math.min(limit,entry.size))
    } finally { closeSync(fd) }
  }

  read(path: string, limit?: number): Edit['data'] {
    ordinary(path)
    if (incoming(path)) {
      const base = this.revision(path)
      if (base === absent) return null
      if (base === directory) return directory
      return this.readPreview(path,base,limit ?? Number.MAX_SAFE_INTEGER).data
    }
    return this.contents(path,limit)
  }

  // A prefix cannot reproduce the full content revision. Use the same file
  // identity as the tree that supplied it, and reject changes during the read.
  readPreview(path:string, base:string, limit:number, oversizeError?:string) {
    ordinary(path)
    let fd:number|undefined
    try {
      if (incoming(path)) {
        const input = openInput(this.root,path)
        fd = input.fd
        const size = Number(input.stat.size)
        check(inputRevision(input.stat) === base,'Resource changed')
        if (size > limit && oversizeError) throw Error(oversizeError)
        const length = Math.min(size,limit)
        const data = prefix(fd,length)
        check(data.length === length,'Resource changed')
        recheckInput(this.root,path,input.stat)
        return {data,size}
      }
      fd = openSync(this.file(path), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
      const entry = fstatSync(fd,{bigint:true})
      check(entry.isFile() && entry.nlink === 1n && base !== 'unreadable', 'File unavailable: ' + path)
      const size = Number(entry.size), key = fileKey(entry)
      if (size > limit) {
        if (oversizeError) throw Error(oversizeError)
        const cached = this.cache.get(path)
        check(cached?.key === key && cached.rev === base, 'Resource changed')
      }
      const length = Math.min(size,limit)
      const data = prefix(fd,length)
      check(data.length === length && fileKey(lstatSync(this.file(path),{bigint:true})) === key &&
        (size > limit || rev(data) === base), 'Resource changed')
      return {data,size}
    } catch (error) {
      // Filesystem errors can include the absolute VM path.
      if (error instanceof Error && 'code' in error) throw Error('File unavailable: ' + path)
      throw error
    } finally { if (fd !== undefined) closeSync(fd) }
  }

  // Check real children, including entries intentionally absent from the UI.
  canRemoveFolder(path:string, removing:(child:string)=>boolean) {
    ordinary(path)
    return readdirSync(this.file(path)).every(name => removing(path + '/' + name))
  }

  localTabs(data?: Buffer): Buffer | null {
    if (data) {
      this.checkBranch()
      this.replace(tabs, data)
      return data
    }
    const content = this.contents(tabs)
    check(content !== directory, 'Invalid tab state')
    return content
  }

  localJobIds() {
    return this.localIds(/^job-([A-Za-z0-9_-]{1,160})\.json$/)
  }

  localIncomingIds() {
    return this.localIds(/^incoming-([A-Za-z0-9_-]{1,160})\.json$/)
  }

  private localIds(pattern:RegExp) {
    return readdirSync(this.file('.space/pending')).flatMap(name => {
      const match = pattern.exec(name)
      return match ? [match[1]] : []
    })
  }

  private localJobPath(id:string) {
    check(/^[A-Za-z0-9_-]{1,160}$/.test(id),'Invalid local job ID')
    return '.space/pending/job-' + id + '.json'
  }

  // The local prompt belongs only to a newly created assignment. Recovery
  // checks that link against both Git trees before removing a checkpoint.
  private checkpointPath({checkpoint,rows}:Journal) {
    if (!checkpoint) return
    const path = '.space/assignments/' + checkpoint.id + '.json'
    check(typeof checkpoint.id === 'string' && /^[a-f0-9]{64}$/.test(checkpoint.rev) &&
      rows.some(r => r.path === path && r.before === absent && blob(r.after)), 'Invalid assignment checkpoint')
    return this.localJobPath(checkpoint.id)
  }

  localJob(id:string,data?:Buffer|null):Buffer|null {
    return this.localRecord(this.localJobPath(id),data)
  }

  localIncoming(id:string,data?:Buffer|null):Buffer|null {
    check(/^[A-Za-z0-9_-]{1,160}$/.test(id),'Invalid local job ID')
    return this.localRecord('.space/pending/incoming-' + id + '.json',data)
  }

  private localRecord(path:string,data?:Buffer|null):Buffer|null {
    if (data !== undefined) {
      this.checkBranch()
      if (data === null) {
        const file = this.file(path)
        if (stat(file)) {
          unlinkSync(file)
          flushDir(dirname(file))
        }
      } else this.replace(path,data)
      return data
    }
    const result = this.contents(path)
    check(result !== directory,'Invalid local job state')
    return result
  }

  private digest(data: Buffer) {
    return createHash(this.zero.length === 64 ? 'sha256' : 'sha1')
      .update('blob ' + data.length + '\0').update(data).digest('hex')
  }

  // Publication checks and snapshots must also work for files larger than
  // the Git output buffer. Compute both digests in one bounded pass.
  private inspect(path:string) {
    permanent(path)
    const file = this.file(path)
    const entry = lstatSync(file,{bigint:true,throwIfNoEntry:false})
    if (!entry || entry.isDirectory()) {
      const value = entry ? directory : absent
      return {rev:value,state:value}
    }
    const key = fileKey(entry)
    const cached = this.cache.get(path)
    if (cached?.key === key) return cached
    const fd = ordinaryViewFile(path) ? openInput(this.root,path).fd :
      openSync(file,constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      const opened = fstatSync(fd,{bigint:true})
      check(opened.isFile() && opened.nlink === 1n && fileKey(opened) === key,'File changed: ' + path)
      const {rev,blob} = hashes(fd,entry.size,this.zero.length === 64 ? 'sha256' : 'sha1')
      check(fileKey(lstatSync(this.file(path),{bigint:true})) === key, 'File changed: ' + path)
      const state = (entry.mode & 0o100n ? '100755 ' : '100644 ') + blob
      const value = {key,rev,state,size:Number(entry.size),mtimeMs:Number(entry.mtimeMs)}
      this.cache.set(path,value)
      return value
    } finally { closeSync(fd) }
  }

  private state(path: string, data?: Edit['data']): State {
    if (data === undefined) return this.inspect(path).state
    if (!Buffer.isBuffer(data)) return data ?? absent
    return (stat(this.file(path))!.mode & 0o100 ? '100755 ' : '100644 ') + this.digest(data)
  }

  revision(path: string) {
    ordinary(path)
    if (incoming(path)) {
      const entry = lstatSync(this.file(path),{bigint:true,throwIfNoEntry:false})
      return !entry ? absent : entry.isDirectory() ? directory : inputRevision(entry)
    }
    return this.inspect(path).rev
  }

  // Match a whole file to the exact Git version an inverse would replace.
  // Restoring old bytes in the working tree cannot hide a different HEAD.
  matchesVersion(path:string, expected:State) {
    const current = this.inspect(path)
    if (current.state === expected && this.matchesAt('HEAD',path,expected)) return current.rev
  }

  // Cleanup must not rely on worktree bytes alone. A later commit may have
  // removed the saved version even if another editor put those bytes back.
  verifiedOutput(path:string,commit:string) {
    ordinary(path)
    const current = this.inspect(path)
    if (!('key' in current) || !this.matchesAt(commit,path,current.state) ||
        !this.matchesAt('HEAD',path,current.state)) return
    // Recheck identity after journaling each claim without invoking Git
    // again for each output. checkIncoming also checks for a changed tip.
    return () => {
      const file = lstatSync(this.file(path),{bigint:true,throwIfNoEntry:false})
      return !!file && fileKey(file) === current.key
    }
  }

  private matchesAt(commit:string,path:string,state:State) {
    const [mode,id] = state.split(' ')
    const entry = this.git(['ls-tree','-z',commit,'--',path])
    if (state === absent) return !entry.length
    return entry.toString() === mode + ' blob ' + id + '\t' + path + '\0'
  }

  private scan(strict = false, skipped?:string[], unreadableInputs?:string[]) {
    const listing = new Map<string, string>()
    const walk = (relative: string) => {
      const folder = join(this.root, relative)
      let names: string[]
      try {
        accessSync(folder,constants.X_OK)
        names = readdirSync(folder)
      } catch {
        if (strict && !incoming(relative)) throw Error('Cannot verify links in ' + (relative || '.'))
        if (incoming(relative)) unreadableInputs?.push(relative)
        else skipped?.push(relative || '.')
        return
      }
      for (const name of names) {
        const path = relative ? relative + '/' + name : name
        if (name.toLowerCase() === '.git' || privateFile.test(path.toLowerCase()) || /[\\\x00-\x1f]/.test(name)) continue
        try {
          const s = lstatSync(join(folder, name), { bigint: true })
          if (s.isDirectory()) {
            listing.set(path, directory)
            walk(path)
          } else if (s.isFile() && s.nlink === 1n) {
            listing.set(path, incoming(path) ? inputRevision(s) : fileKey(s))
          } else if (incoming(path)) unreadableInputs?.push(path)
        } catch (error) {
          if (strict && !incoming(path)) throw error
          if (incoming(path)) unreadableInputs?.push(path)
          else skipped?.push(path)
          // The next inventory reconciles racing removals.
        }
      }
    }
    walk('')
    return listing
  }

  // Listing sources for a read-only check does not require hashing every file.
  filePaths(skipped:string[]) {
    const listing = this.scan(false,skipped)
    return [...listing].filter(([path,key]) => !incoming(path) && key !== directory).map(([path]) => path).sort()
  }

  tree(strict = false, unreadableInputs?:string[], metadata = false): Entry[] {
    const entries: Entry[] = []
    const skipped = metadata ? [] : unreadableInputs
    const listing = this.scan(strict,skipped,unreadableInputs)
    const unavailable = new Set(skipped)
    for (const [path, key] of listing) {
      const dir = key === directory
      let rev:string = directory
      if (!dir) {
        try {
          if (incoming(path)) {
            accessSync(this.file(path), constants.R_OK)
            rev = key
          } else {
            const cached = this.cache.get(path)
            rev = cached?.key === key ? cached.rev : this.revision(path)
          }
        } catch { rev = 'unreadable' }
      }
      const entry:Entry = {path, dir, rev}
      if (metadata) {
        if (unavailable.has(path) || rev === 'unreadable') entry.unavailable = true
        else if (!dir && ordinaryViewFile(path)) {
          const cached = this.cache.get(path)
          if (cached?.rev === rev) {
            entry.size = cached.size
            entry.mtimeMs = cached.mtimeMs
          }
        }
      }
      entries.push(entry)
    }
    for (const path of this.cache.keys()) if (!listing.has(path)) this.cache.delete(path)
    return entries.sort((a, b) => Number(b.dir) - Number(a.dir) || a.path.localeCompare(b.path))
  }

  private eligible() {
    const valid = this.scan()
    return records(this.git(['ls-files', '--others', '--exclude-standard', '-z']))
      .filter(path => !incoming(path) && valid.has(path) && valid.get(path) !== directory)
  }

  private treeAt(hash: string): Listing {
    const listing = new Map<string, State>()
    if (hash) for (const entry of records(this.git(['ls-tree', '-rz', hash]))) {
      const [meta, path] = entry.split('\t', 2)
      const [mode, , id] = meta.split(' ')
      listing.set(path, mode + ' ' + id)
    }
    return listing
  }

  private stages(index?: string): Listing {
    const listing = new Map<string, State>()
    for (const entry of records(this.run(['ls-files', '--stage', '-z'], '', index))) {
      const [meta, path] = entry.split('\t', 2)
      const [mode, id, stage] = meta.split(' ')
      check(stage === '0', 'Resolve Git conflict at ' + path)
      listing.set(path, mode + ' ' + id)
    }
    return listing
  }

  private exclusions(paths: string[]) {
    const skipped = new Map<string, string>()
    if (!paths.length) return skipped
    const parts = records(this.run(['check-ignore', '--no-index', '-v', '-z', '--stdin'],
      paths.join('\0') + '\0', undefined, true))
    for (let i = 0; i < parts.length; i += 4) {
      const [file, line, pattern, path] = parts.slice(i, i + 4)
      if (!pattern.startsWith('!')) skipped.set(path, path + ' ignored by ' + file + ':' + line + ' ' + pattern)
    }
    return skipped
  }

  // Check a whole folder before loading any contents for link repairs. Undo
  // must be able to recreate the source at its original path.
  checkMove(moves:Move[]) {
    for (const {from,to} of moves) {
      const source = stat(this.file(from))
      check(source,'Stale revision for ' + from)
      check(source.isDirectory() || source.size <= gitOutputLimit,'Cannot undo move of a file larger than 256 MiB: ' + from)
      check(!stat(this.file(to)),'Name already taken: ' + to)
    }
    const ignored = this.exclusions(moves.flatMap(({from,to}) => [from,to]))
    for (const path of ignored.keys()) throw Error('Cannot undo move of a path ignored by Git: ' + path)
  }

  private checkBranch() {
    check(!this.blocked, this.warning)
    check(this.symbolic() === this.branch && this.head() === this.tip, 'Git branch or tip changed. Refresh before editing.')
    check(!stat(join(this.root, '.git/index.lock')), 'Git index locked')
  }

  // update-index can silently displace a staged file in a parent component
  // or children of a staged directory when installing a new file.
  private checkCreates(files:string[], index:Listing) {
    if (!files.length) return
    const newFiles = new Set(files)
    for (const path of files) {
      for (let parent = dirname(path); parent !== '.'; parent = dirname(parent))
        check(!index.has(parent), 'Staged changes at ' + parent)
    }
    for (const path of index.keys()) {
      for (let parent = dirname(path); parent !== '.'; parent = dirname(parent))
        check(!newFiles.has(parent), 'Staged changes at ' + path)
    }
  }

  private safeIndex(paths: string[], old: Listing, creating:string[] = []) {
    const index = this.stages()
    this.checkCreates(creating,index)
    for (const path of paths) {
      check(old.get(path) === index.get(path), 'Staged changes at ' + path)
      check(!old.has(path) || blob(old.get(path)!), 'Unsupported Git entry at ' + path)
    }
  }

  // Hash a set of pre-existing versions together, outside the user's index.
  // Never apply Git clean filters to either originals or replacement bytes.
  private capture(title: string, paths: string[], initial = false) {
    paths = paths.filter(path => !incoming(path))
    if (!paths.length && !initial) return
    this.checkBranch()
    const old = this.treeAt(this.tip)
    const index = this.stages()
    const ignored = this.exclusions(paths.filter(p => !old.has(p)))
    const files: string[] = []
    const rows: Row[] = []
    for (const path of paths) {
      if (ignored.has(path) || index.get(path) !== old.get(path) || (old.has(path) && !blob(old.get(path)!))) continue
      try {
        const file = this.file(path)
        const s = stat(file)
        if (!s && old.has(path)) rows.push({ path, before: absent, after: absent })
        else if (s?.isFile()) {
          accessSync(file, constants.R_OK)
          files.push(path)
        }
      } catch { /* Skip inaccessible entries without interpreting them as deletions. */ }
    }
    if (files.length) {
      const hashes = this.run(['hash-object', '-w', '--no-filters', '--stdin-paths'],
        files.map(p => JSON.stringify(p)).join('\n') + '\n').toString().trim().split('\n')
      check(hashes.length === files.length, 'Incomplete Git capture')
      for (const [i, path] of files.entries()) {
        const mode = stat(this.file(path))!.mode & 0o100 ? '100755 ' : '100644 '
        const state = mode + hashes[i]
        if (old.get(path) !== state) rows.push({ path, before: state, after: state })
      }
    }
    if (initial || rows.length) this.publish(title, rows, old)
  }

  draftWrites() {
    return [...this.drafts.values()].map(({path, rev, op}) => ({path, rev, op}))
  }

  // Only a live window can issue a new write. One counter per window also
  // rejects stale writes when the file has returned to the same bytes.
  openWriter() {
    const writer = randomUUID()
    this.writers.set(writer,0)
    return writer
  }

  closeWriter(writer:string) {
    this.writers.delete(writer)
  }

  checkWrite(writer:string, op:string) {
    const previous = this.writers.get(writer)
    const sequence = Number(op.split(':')[2])
    check(previous !== undefined && Number.isSafeInteger(sequence) && sequence > previous
      && op === 'draft:' + writer + ':' + sequence, 'Draft write has been superseded')
    return () => this.writers.set(writer,sequence)
  }

  replayDraft(op: string, hash: string) {
    for (const draft of this.drafts.values()) {
      if (draft.op !== op) continue
      check(draft.hash === hash, 'Operation ID reused with different arguments')
      check(this.revision(draft.path) === draft.rev, 'Stale revision for ' + draft.path)
      return {rev:draft.rev, pending:op}
    }
  }

  // Save the current document independently of Git. The previous receipt stays
  // intact until both the replacement and its directory entry are durable.
  writeDraft(path: string, base: string, text: string, writer: string, op: string, hash: string) {
    checkDraft(path,text)
    const replay = this.replayDraft(op,hash)
    if (replay) return replay
    const accepted = this.checkWrite(writer,op)
    this.checkBranch()
    const data = this.contents(path)
    check(Buffer.isBuffer(data) && rev(data) === base, 'Stale revision for ' + path)
    const before = this.state(path,data)
    let active = this.drafts.get(path)
    if (active && (active.writer !== writer || this.draftState(active) !== before || active.deadline <= this.now())) {
      this.publishDraft(active, active.deadline <= this.now())
      active = undefined
    }
    if (active) {
      this.safeIndex([path],new Map([[path,active.original]]))
    } else {
      const old = this.treeAt(this.tip)
      this.safeIndex([path],old)
      if (old.get(path) !== before) {
        this.capture('Space external',[path])
        check(this.treeAt(this.tip).get(path) === before, 'Cannot record original: ' + path)
      }
    }
    const next = this.cadence.get(path)
    const now = this.now()
    const deadline = next?.writer === writer && next.deadline > now ? next.deadline : now + interval
    const bytes = Buffer.from(text)
    const draft = draftRecord.parse({
      path, branch:this.branch, anchor:active?.anchor ?? this.tip, original:active?.original ?? before,
      writer, id:active?.id ?? randomUUID(), deadline:active?.deadline ?? deadline,
      text, base, rev:rev(bytes), op, hash
    })
    const mode = stat(this.file(path))!.mode & 0o777
    this.replace(writing,json(draft))
    try { this.fault?.('draft-prepared') }
    catch (e) { this.block(e); throw e }
    try {
      this.replace(path,bytes,mode,() => check(this.state(path) === before, 'External edit at ' + path))
      this.fault?.('draft-replaced')
      this.promoteDraft(draft)
    } catch (e) {
      // If the note was not installed the previous receipt is still valid.
      // An uncertain replacement needs startup reconciliation before reuse.
      try {
        if (this.state(path) === before && stat(this.file(writing))) this.install(writing,absent)
        else this.block(e)
      } catch (failure) { this.block(failure) }
      throw e
    }
    this.drafts.set(path,draft)
    this.cadence.delete(path)
    accepted()
    return {rev:draft.rev,pending:op}
  }

  private promoteDraft(draft:Draft) {
    const file = this.file(draftFile(draft.path))
    renameSync(this.file(writing),file)
    flushDir(dirname(file))
  }

  private draftState(draft:Draft) {
    return draft.original.slice(0,7) + this.digest(Buffer.from(draft.text))
  }

  private recoverDrafts() {
    const load = (file:string) => {
      const raw = this.contents(file)
      check(Buffer.isBuffer(raw), 'Invalid pending draft')
      const draft = draftRecord.parse(JSON.parse(raw.toString()))
      checkDraft(draft.path,draft.text)
      this.file(draft.path)
      check(draft.branch === this.branch && draft.rev === rev(Buffer.from(draft.text))
        && (file === writing || file === draftFile(draft.path)), 'Invalid draft recovery record for ' + draft.path)
      return draft
    }
    if (stat(this.file(writing))) {
      const draft = load(writing)
      const disk = this.revision(draft.path)
      if (disk === draft.rev) this.promoteDraft(draft)
      else if (disk === draft.base) this.install(writing,absent)
      else throw Error('Draft recovery conflict at ' + draft.path + '. Preserved both versions.')
    }
    for (const name of readdirSync(this.file('.space/pending'))) {
      if (!/^draft-.*\.json$/.test(name)) continue
      const draft = load('.space/pending/' + name)
      this.drafts.set(draft.path,draft)
    }
    this.finishDrafts()
  }

  // If publication advanced the branch just before a crash, verify the
  // original receipt on this file before removing its local recovery copy.
  private draftPublished(draft: Draft, after: State) {
    if (draft.anchor === this.tip) return false
    check(this.text(['rev-list','--count',draft.anchor,'--not','HEAD']) === '0',
      'Draft recovery conflict: Git history changed at ' + draft.path)
    const first = this.text(['log','--first-parent','--reverse','--format=%H',draft.anchor+'..HEAD','--',draft.path]).split('\n')[0]
    if (!first) return false
    const saved = readRecord(this.text(['show','-s','--format=%B', first]),[draft.path],[])?.change
    check(saved?.id === draft.id && saved.op === draft.op && saved.hash === draft.hash
      && this.treeAt(first).get(draft.path) === after, 'Draft recovery conflict: committed file changed at ' + draft.path)
    return true
  }

  private publishDraft(draft:Draft, timed = false) {
    const {path, original, id, op, hash, writer, deadline} = draft
    this.checkBranch()
    const old = this.treeAt(this.tip)
    this.safeIndex([path],old)
    const after = this.draftState(draft)
    if (!this.draftPublished(draft,after)) {
      check(old.get(path) === original,'Draft recovery conflict at ' + path)
      if (after !== original) {
        const change:Change = {
          id,op,hash,origin:'You',action:'editText',time:new Date(this.now()).toISOString(),paths:[path]
        }
        this.writeBlob(Buffer.from(draft.text))
        this.publish(changeMessage(change,undefined,[]),[{path,before:original,after}],old,change,undefined,true)
      }
    }
    this.fault?.('draft-published')
    // A different program may already have replaced or removed the file.
    // Always retain our bytes first, then capture its version independently.
    if (this.state(path) !== after) this.capture('Space external',[path])
    else if (timed && deadline + interval > this.now()) this.cadence.set(path,{op,writer,deadline:deadline+interval})
    this.install(draftFile(path),absent)
    this.drafts.delete(path)
  }

  finishDraft(path:string, op:string) {
    const active = this.drafts.get(path)
    if (active?.op === op) this.publishDraft(active)
    if (this.cadence.get(path)?.op === op) this.cadence.delete(path)
  }

  finishDrafts() {
    for (const draft of this.drafts.values()) this.publishDraft(draft)
    this.cadence.clear()
  }

  // An empty directory can become unreadable without any file revisions changing.
  private inventory() {
    const skipped:string[] = []
    return {files:this.scan(false,skipped),skipped}
  }

  observe(): boolean {
    const next = this.inventory()
    const paths = new Set([...this.observed.files.keys(), ...next.files.keys()])
    const changed = [...paths].filter(path => this.observed.files.get(path) !== next.files.get(path))
    const availability = this.observed.skipped.length !== next.skipped.length ||
      next.skipped.some((path,i) => path !== this.observed.skipped[i])
    if (this.blocked) {
      this.observed = next
      return availability || !!changed.length
    }
    const previous = this.tip
    const active = this.drafts.size
    const warning = this.warning
    try {
      check(this.symbolic() === this.branch, 'Branch changed. Restart Space on the selected branch.')
      this.tip = this.head()
      for (const [path,timer] of this.cadence) if (timer.deadline <= this.now()) this.cadence.delete(path)
      const failures: string[] = []
      for (const draft of this.drafts.values()) {
        try {
          const due = draft.deadline <= this.now()
          if (due || (changed.includes(draft.path) && this.state(draft.path) !== this.draftState(draft)))
            this.publishDraft(draft,due)
        } catch (e) { failures.push('Could not record version for ' + draft.path + '. ' + message(e)) }
      }
      const external = changed.filter(path => !this.drafts.has(path))
      if (external.length) {
        try { this.capture('Space external', external) }
        catch (e) { if (!failures.length) throw e }
      }
      if (failures.length) throw Error(failures.join(' '))
      // Retry the same observation on a transient Git failure. Advancing
      // earlier would lose the version as soon as the index lock is gone.
      this.observed = next
      this.warning = this.incomingWarning()
    } catch (e) {
      this.warning = message(e)
    }
    return availability || !!changed.length || previous !== this.tip || warning !== this.warning || active !== this.drafts.size
  }

  private streamBlob({fd,rev}:FileSource) {
    const stat = fstatSync(fd,{bigint:true})
    const changed = 'Input changed. Check this file again.'
    check(stat.isFile() && stat.nlink === 1n,changed)
    const saved = hashes(fd,stat.size,this.zero.length === 64 ? 'sha256' : 'sha1')
    check(rev === undefined || rev === saved.rev,changed)
    // Let Git open the pinned descriptor as a regular file. It can stream a
    // known length without buffering stdin, regardless of the caller's offset.
    const object = this.run(['hash-object','-w','--no-filters','/proc/self/fd/0'],undefined,undefined,false,
      {source:fd}).toString().trim()
    check(object === saved.blob && fileKey(fstatSync(fd,{bigint:true})) === fileKey(stat),changed)
    return saved
  }

  commit(change: Change, edits: StoredEdit[], completion?: CompletedAssignment, initial?: InitialCheckpoint): string {
    this.checkBranch()
    const items = new Map<string, StoredEdit>()
    for (const edit of edits) {
      ordinary(edit.path)
      permanent(edit.path)
      check(edit.path !== '.space' && !items.has(edit.path), 'Invalid or duplicate target: ' + edit.path)
      items.set(edit.path, edit)
    }
    for (const path of items.keys()) {
      const draft = this.drafts.get(path)
      if (draft) this.publishDraft(draft)
      this.cadence.delete(path)
    }
    const old = this.treeAt(this.tip)
    for (const { path, data } of items.values()) {
      if (data === null) continue
      for (let parent = dirname(path); parent !== '.'; parent = dirname(parent)) {
        const explicit = items.get(parent)
        if (explicit) check(explicit.data === directory, 'Invalid parent: ' + parent)
        else if (!stat(this.file(parent))) items.set(parent, { path: parent, base: absent, data: directory })
      }
    }
    const paths = [...items.keys()]
    const creating = edits.filter(e => e.base === absent && e.data && e.data !== directory).map(e => e.path)
    this.safeIndex(paths, old, creating)
    const saving = change.action === 'create' || change.action === 'replace'
    if (saving) {
      const target = edits[0]
      check(edits.length === 1 && change.paths.length === 1 && target.path === change.paths[0] &&
        ordinaryViewFile(target.path) && target.data && target.data !== directory &&
        (change.action === 'create' ? target.base === absent : revision.safeParse(target.base).success),
      'Expected a single file and its current revision')
    }
    const whole = saving || edits.some(e => 'wholeFile' in e)
    // Undo must be able to read each deleted blob and recreate its now-untracked path.
    const deletion = (path:string) => !change.hidden && items.get(path)?.data === null
    const ignored = this.exclusions(paths.filter(path => whole || !old.has(path) || deletion(path)))
    for (const [path,reason] of ignored) {
      if (deletion(path)) throw Error('Cannot undo deletion of a path ignored by Git: ' + path)
      throw new Error(reason)
    }
    const rows: Row[] = []
    let checkSource: (() => void) | undefined
    for (const item of items.values()) {
      const {path,base,data} = item
      const current = this.inspect(path)
      const {rev:live, state:before} = current
      if (!whole && !change.hidden) {
        const operation = change.moves?.length ? 'move' : deletion(path) ? 'deletion' : 'edit'
        // A repaired link can grow a neighboring file past the size that
        // selective Undo can read, even when the moved file itself is small.
        const size = Math.max('size' in current ? current.size : 0,Buffer.isBuffer(data) ? data.length : 0)
        check(size <= gitOutputLimit,'Cannot undo ' + operation + ' of a file larger than 256 MiB: ' + path)
      }
      check(live === base, 'Stale revision for ' + path)
      if (whole && before === absent) check(!old.has(path),'Name already taken: ' + path)
      check(!(before === directory && data && data !== directory) && !(blob(before) && data === directory), 'Cannot replace file type: ' + path)
      if (before === directory && data === null) {
        check(this.canRemoveFolder(path,child => items.get(child)?.data === null), 'Directory contents changed: ' + path)
      }
      const source = change.moves?.find(move => move.to === path)?.from
      const executable = source ? !!((stat(this.file(source))?.mode ?? 0) & 0o100) : before.startsWith('100755')
      let after:State
      if (data && data !== directory) {
        let object:string
        if (Buffer.isBuffer(data)) {
          object = this.writeBlob(data)
          if (saving) {
            const saved = rev(data)
            check(object === this.digest(data) && (!change.savedRev || change.savedRev === saved),'Cannot verify saved file')
            change.savedRev = saved
          }
        } else if ('fd' in data) {
          check(saving,'Unexpected file source')
          const saved = this.streamBlob(data)
          check(!change.savedRev || change.savedRev === saved.rev,'Input changed. Check this file again.')
          change.savedRev = saved.rev
          checkSource = data.verify
          object = saved.blob
        } else {
          check(!saving && /^[a-f0-9]{40,64}$/.test(data.blob),'Invalid saved file')
          object = data.blob
        }
        after = (executable ? '100755 ' : '100644 ') + object
      } else after = data ?? absent
      rows.push({ path, before, after })
    }
    change.dirsBefore = rows.filter(r => r.before === directory).map(r => r.path)
    change.dirsAfter = rows.filter(r => r.after === directory).map(r => r.path)
    const inputs = rows.filter(r => tracked(r.before) !== (old.get(r.path) ?? absent))
    if (inputs.length) this.capture('Space external', inputs.map(r => r.path))
    const parent = inputs.length ? this.treeAt(this.tip) : old
    for (const row of rows) {
      check((parent.get(row.path) ?? absent) === tracked(row.before), 'Cannot record original: ' + row.path)
      if ((whole || deletion(row.path)) && blob(row.before)) {
        // A tree entry alone does not guarantee that Git can read the original.
        const fd = openSync('/dev/null','w')
        try { this.run(['cat-file','blob',oid(row.before)],undefined,undefined,false,{target:fd}) }
        finally { closeSync(fd) }
      }
    }
    const removed = rows.filter(r => blob(r.before) && r.after === absent).map(r => r.path)
    const verify = whole ? () => {
      check(!this.exclusions(paths).size,'Saved path is now ignored by Git')
      checkSource?.()
    } : undefined
    const hash = this.publish(changeMessage(change, completion, removed), rows, parent, change, initial,false,verify)
    if (!this.drafts.size) this.warning = this.incomingConflict
    return hash
  }

  private writeBlob(data: Buffer) {
    return this.run(['hash-object', '-w', '--no-filters', '--stdin'], data).toString().trim()
  }

  private update(index: string, rows: Row[]) {
    const input = rows.filter(r => blob(r.before) || blob(r.after) || r.after === absent)
      .map(row => (blob(row.after) ? row.after : '0 ' + this.zero) + '\t' + row.path + '\0').join('')
    if (input) this.run(['update-index', '-z', '--index-info'], input, index)
  }

  private candidate(title: string, rows: Row[], old: Listing) {
    const index = join(this.root, '.git', 'space-' + randomUUID())
    try {
      this.run(['read-tree', this.tip || '--empty'], '', index)
      this.update(index, rows)
      const built = this.stages(index)
      const expected = new Map(old)
      for (const row of rows) {
        if (blob(row.after)) expected.set(row.path, row.after)
        else expected.delete(row.path)
      }
      check(expected.size === built.size && [...expected].every(([path, value]) => built.get(path) === value),
        'Git target collides with existing content')
      const tree = this.run(['write-tree'], '', index).toString().trim()
      // Large moves can exceed the platform's argument length limit.
      return this.run(['commit-tree', tree, ...(this.tip ? ['-p', this.tip] : [])], title + '\n').toString().trim()
    } finally { if (stat(index)) unlinkSync(index) }
  }

  private replace(path: string, data: Buffer | string, mode = 0o600, verify?: () => void,
    install?: {target:string, create:boolean, mark?:()=>void}) {
    const target = install?.target ?? this.file(path)
    const temp = this.file('.space/pending/' + randomUUID())
    let fd:number|undefined
    try {
      if (typeof data === 'string') {
        fd = openSync(temp,'wx',mode)
        this.run(['cat-file','blob',data],undefined,undefined,false,{target:fd})
        fsyncSync(fd)
      } else writeFileSync(temp, data, { mode, flag: 'wx', flush: true })
      chmodSync(temp, mode)
      verify?.()
      if (install?.create) {
        linkSync(temp,target)
        install.mark?.()
        unlinkSync(temp)
      } else {
        renameSync(temp, target)
        install?.mark?.()
      }
      flushDir(dirname(target))
      if (fd !== undefined) return installation(fstatSync(fd,{bigint:true}))
    } finally {
      if (fd !== undefined) closeSync(fd)
      if (stat(temp)) unlinkSync(temp)
    }
  }

  private install(path: string, state: State, expected?:State, mark?:()=>void) {
    permanent(path)
    const absolute = this.file(path)
    const parent = ordinaryViewFile(path) ? openParent(this.root,path) : undefined
    try {
      const file = parent === undefined ? absolute : '/proc/self/fd/'+parent+'/'+basename(path)
      if (state === directory) mkdirSync(file)
      else if (state === absent) {
        if (expected !== undefined) check(this.state(path) === expected,'External edit at ' + path)
        if (stat(file)?.isDirectory()) rmdirSync(file)
        else unlinkSync(file)
      } else {
        const prior = lstatSync(file,{bigint:true,throwIfNoEntry:false})
        check(expected === absent ? !prior : prior?.isFile() && prior.nlink === 1n,'External edit at ' + path)
        const mode = prior ? Number(prior.mode & 0o777n) : state.startsWith('100755') ? 0o755 : 0o644
        // Streaming a large Git object can take seconds. Compare the original
        // again immediately before the final link or rename.
        return this.replace(path,oid(state),mode,() => {
          check(this.state(path) === expected && (!prior || fileKey(prior) === fileKey(lstatSync(file,{bigint:true}))),
            'External edit at ' + path)
        },{target:file,create:expected === absent,mark})
      }
      mark?.()
      flushDir(dirname(file))
      if (state === directory) return installation(lstatSync(file,{bigint:true}))
    } finally { if (parent !== undefined) closeSync(parent) }
  }

  private stillInstalled(row:Row) {
    return row.installed === undefined || row.installed === installation(lstatSync(this.file(row.path),{bigint:true}))
  }

  private clear() {
    unlinkSync(this.file(pending))
    flushDir(dirname(this.file(pending)))
  }

  private publish(title: string, rows: Row[], old: Listing, change?: Change, initial?: InitialCheckpoint,
    historyOnly?: boolean, verify?: () => void) {
    for (const row of rows) permanent(row.path)
    const paths = rows.map(r => r.path)
    const creating = rows.filter(r => r.before === absent && blob(r.after)).map(r => r.path)
    const candidate = this.candidate(title, rows, old)
    const journal: Journal = {
      id: change?.id ?? title, op: change?.op ?? title, branch: this.branch,
      old: this.tip, candidate, rows, historyOnly,
      checkpoint: initial && {id:initial.id,rev:rev(initial.data)}
    }
    const checkpoint = this.checkpointPath(journal)
    // Create parents first. Remove empty directories after their children.
    const rank = (r: Row) => r.after === directory ? r.path.length : r.before === directory ? -r.path.length + 100000 : 50000
    rows.sort((a, b) => rank(a) - rank(b))
    this.checkBranch()
    this.safeIndex(paths, old, creating)
    if (!historyOnly) for (const row of rows) check(this.state(row.path) === row.before, 'External edit at ' + row.path)
    check(!stat(this.file(pending)), 'Unresolved pending write')
    if (checkpoint) check(!stat(this.file(checkpoint)), 'A local checkpoint already exists for this assignment.')
    // Matching bytes alone cannot identify our installation. A blank marker
    // tells recovery to preserve a path if a crash interrupts identification.
    if (verify) for (const row of rows) {
      if (row.before !== row.after && row.after !== absent) row.installed = ''
    }
    this.replace(pending, json(journal))
    const installed = new Set<string>()
    let fault = false
    const notify = (point: string) => {
      if (change && this.fault) {
        fault = true
        this.fault(point)
        fault = false
      }
    }
    try {
      if (initial && checkpoint) {
        const file = this.file(checkpoint)
        writeFileSync(file,initial.data,{flag:'wx',mode:0o600,flush:true})
        flushDir(dirname(file))
      }
      let count = 0
      if (!historyOnly) for (const row of rows) {
        if (row.before === row.after) continue
        check(this.state(row.path) === row.before, 'External edit at ' + row.path)
        // A directory flush can fail after installation. Include that path in
        // recovery as soon as the filesystem operation itself succeeds.
        const identity = this.install(row.path,row.after,row.before,() => installed.add(row.path))
        if (row.installed !== undefined) {
          check(identity,'Cannot verify installed path: ' + row.path)
          row.installed = identity
          this.replace(pending,json(journal))
        }
        if (++count === 1) notify('after-first')
      }
      notify('before-ref')
      this.checkBranch()
      this.safeIndex(paths, old, creating)
      if (!historyOnly) for (const row of rows)
        check(this.state(row.path) === row.after && this.stillInstalled(row), 'External edit at ' + row.path)
      if (checkpoint) check(rev(this.contents(checkpoint)) === journal.checkpoint!.rev, 'External edit at ' + checkpoint)
      verify?.()
      if (verify) for (const row of rows) check(this.stillInstalled(row),'External edit at ' + row.path)
      this.run(['update-ref', '--no-deref', this.branch, candidate, this.tip || this.zero])
      this.tip = candidate
      notify('after-ref')
      this.reconcile(journal)
      this.checkBranch()
      this.clear()
      return candidate
    } catch (e) {
      if (!fault) {
        try { this.recover(installed) } catch (recovery) { this.block(recovery) }
      } else this.block(e)
      throw e
    }
  }

  // Work under Git's index lock. Begin with the current real index so that
  // unrelated staging is preserved, including staging during publication.
  private reconcile(journal: Journal) {
    const index = join(this.root, '.git/index')
    const lock = index + '.lock'
    const fd = openSync(lock, 'wx', 0o600)
    closeSync(fd)
    const temp = index + '.' + randomUUID()
    let locked = true
    try {
      if (stat(index)) {
        check(stat(index)?.isFile(), 'Invalid Git index')
        writeFileSync(temp, readFileSync(index), { flag: 'wx' })
      }
      const stages = this.stages(temp)
      const old = this.treeAt(journal.old)
      const update: Row[] = []
      const conflicts: string[] = []
      for (const row of journal.rows) {
        const current = stages.get(row.path) ?? absent
        if (current === tracked(row.after)) continue
        if (current === (old.get(row.path) ?? absent)) update.push(row)
        else conflicts.push(row.path)
      }
      if (update.length) {
        this.checkCreates(update.filter(r => r.before === absent && blob(r.after)).map(r => r.path),stages)
        this.update(temp, update)
        writeFileSync(lock, readFileSync(temp), { flush: true })
        renameSync(lock, index)
        locked = false
        flushDir(dirname(index))
      }
      check(!conflicts.length, 'Intervening staging at ' + conflicts.join(', '))
    } finally {
      if (stat(temp)) unlinkSync(temp)
      if (locked) unlinkSync(lock)
    }
  }

  private recover(installed?:Set<string>) {
    const raw = this.contents(pending)
    if (raw === null) return
    check(Buffer.isBuffer(raw), 'Invalid pending record')
    const journal: Journal = JSON.parse(raw.toString())
    const { branch, old, candidate, rows } = journal
    check(branch === this.branch && this.symbolic() === branch && /^[a-f0-9]{40,64}$/.test(candidate)
      && this.text(['show', '-s', '--format=%P', candidate]) === old,
    'Recovery conflict: unexpected branch or candidate')
    const actual = this.head()
    const published = !!actual && this.text(['rev-list', '--count', candidate, '--not', 'HEAD']) === '0'
    check(published || actual === old, 'Recovery conflict: Git tip changed')
    if (published && actual !== candidate) {
      const current = this.treeAt(actual)
      check(rows.every(row => (current.get(row.path) ?? absent) === tracked(row.after)),
        'Recovery conflict: newer changes to pending paths')
    }
    const before = this.treeAt(old)
    const after = this.treeAt(candidate)
    for (const row of rows) {
      permanent(row.path)
      this.file(row.path)
      check(!privateFile.test(row.path.toLowerCase())
        && [row.before, row.after].every(s => s === absent || s === directory || /^100(644|755) [a-f0-9]{40,64}$/.test(s))
        && (after.get(row.path) ?? absent) === tracked(row.after)
        && (row.before === row.after || (before.get(row.path) ?? absent) === tracked(row.before)),
      'Invalid recovery path: ' + row.path)
    }
    const checkpoint = this.checkpointPath(journal)
    if (published) this.reconcile(journal)
    const conflicts: string[] = []
    if (!journal.historyOnly) for (const row of published ? rows : [...rows].reverse()) {
      if (!published && installed && !installed.has(row.path)) continue
      try {
        const state = this.state(row.path)
        if (published) {
          if (state !== row.after) conflicts.push(row.path)
        } else if (state !== row.before) {
          if (state !== row.after || !this.stillInstalled(row)) conflicts.push(row.path)
          else if (state !== directory || row.before !== absent || !readdirSync(this.file(row.path)).length)
            this.install(row.path, row.before, row.after)
        }
      } catch { conflicts.push(row.path) }
    }
    check(!conflicts.length, 'Recovery conflict at ' + conflicts.join(', ') + '. Preserved outside changes and ' + pending)
    if (!published && checkpoint) {
      const current = this.contents(checkpoint)
      if (current !== null) {
        check(rev(current) === journal.checkpoint!.rev, 'Recovery conflict at ' + checkpoint)
        this.install(checkpoint, absent)
      }
    }
    this.clear()
    this.tip = actual
  }
}
