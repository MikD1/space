import { isUtf8 } from 'node:buffer'
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync,
  realpathSync, watch, type BigIntStats, type FSWatcher } from 'node:fs'
import { basename, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setImmediate as yieldBatch } from 'node:timers/promises'
import { parentPort, workerData } from 'node:worker_threads'
import { visit } from 'unist-util-visit'
import { csvLimit, csvPath, parseCsv } from '../shared/csv.ts'
import { incoming } from '../shared/incoming.ts'
import { parseMarkdown } from '../shared/markdown.ts'
import { fold, indexedNote, matchRange, readTranscript, type Coverage, type LinksArgs,
  type SearchArgs, type SearchHit, type TasksArgs } from '../shared/search.ts'
import { rev } from './store.ts'
import type { IndexRequest } from './search.ts'

const port = parentPort!
const root = realpathSync(workerData)
const db = new DatabaseSync(':memory:')
db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE files(path TEXT PRIMARY KEY, rev TEXT, title TEXT);
  CREATE TABLE passages(path TEXT REFERENCES files ON DELETE CASCADE,
    start INTEGER, title INTEGER, original TEXT, folded TEXT, PRIMARY KEY(path, start));
  CREATE TABLE headings(path TEXT REFERENCES files ON DELETE CASCADE,
    start INTEGER, end INTEGER, depth INTEGER, text TEXT, PRIMARY KEY(path, start));
  CREATE TABLE links(path TEXT REFERENCES files ON DELETE CASCADE,
    start INTEGER, end INTEGER, target TEXT, excerpt TEXT, highlight INTEGER, length INTEGER,
    PRIMARY KEY(path, start));
  CREATE INDEX incoming ON links(target, path, start);
  CREATE TABLE tasks(path TEXT REFERENCES files ON DELETE CASCADE,
    box INTEGER, due TEXT, done INTEGER, heading TEXT, task TEXT, PRIMARY KEY(path, box));
  CREATE INDEX status ON tasks(done, due);
  CREATE INDEX dates ON tasks(due);
  CREATE INDEX sections ON tasks(heading);
  CREATE TABLE messages(path TEXT REFERENCES files ON DELETE CASCADE,
    conversation TEXT, message TEXT, position INTEGER, original TEXT, folded TEXT,
    PRIMARY KEY(conversation, message));
  CREATE INDEX transcript ON messages(path);
  CREATE TABLE records(path TEXT REFERENCES files ON DELETE CASCADE,
    position INTEGER, original TEXT, folded TEXT, PRIMARY KEY(path, position));
`)
const remove = db.prepare('DELETE FROM files WHERE path=?')
const file = db.prepare('INSERT INTO files VALUES (?,?,?)')
const passage = db.prepare('INSERT INTO passages VALUES (?,?,?,?,?)')
const heading = db.prepare('INSERT INTO headings VALUES (?,?,?,?,?)')
const link = db.prepare('INSERT INTO links VALUES (?,?,?,?,?,?,?)')
const task = db.prepare('INSERT INTO tasks VALUES (?,?,?,?,?,?)')
const message = db.prepare('INSERT INTO messages VALUES (?,?,?,?,?,?)')
const record = db.prepare('INSERT INTO records VALUES (?,?,?,?)')

const chat = (path: string) => path.startsWith('.space/chats/')
const source = (path: string) => indexedNote(path) || csvPath(path) || /^\.space\/chats\/[A-Za-z0-9_-]{1,160}\.md$/.test(path)

// Link repair targets a URL or definition. Backlinks point to each use in the
// document, including repeated uses of a definition declared later in the file.
function indexLinks(path: string, text: string, parsed: ReturnType<typeof parseMarkdown>) {
  visit(parsed.root, node => {
    if (node.type !== 'link' && node.type !== 'linkReference') return
    const target = node.type === 'link' ? node.data?.target : parsed.definitions.get(node.identifier)?.target
    if (!target || !indexedNote(target.path)) return
    const from = node.position!.start.offset!, to = node.position!.end.offset!
    const label = node.children.length
      ? text.slice(node.children[0].position!.start.offset,node.children.at(-1)!.position!.end.offset)
      : basename(target.path).slice(0,-3)
    const before = text.slice(Math.max(0,from-80),from).split(/[\r\n]/).at(-1)!.replace(/^[\udc00-\udfff]/,'')
    const after = text.slice(to,to+100).split(/[\r\n]/)[0].replace(/[\ud800-\udbff]$/,'')
    const shown = label.slice(0,100).replace(/[\ud800-\udbff]$/,'')
    link.run(path,from,to,target.path,before+shown+after,before.length,shown.length)
  })
}

function prepare(path: string, data: Buffer) {
  if (data.includes(0) || !isUtf8(data)) throw Error('Unreadable text')
  const text = data.toString(), revision = rev(data)
  if (csvPath(path)) {
    const {rows} = parseCsv(text)
    return () => {
      file.run(path, revision, basename(path))
      rows.forEach((values,position) => {
        // Neither CSV values nor search terms can contain NUL. Each record
        // matches at most once and a match cannot span two cells.
        const original = values.join('\0')
        record.run(path,position,original,fold(original))
      })
    }
  }
  if (chat(path)) {
    const conversation = readTranscript(text)
    if (path !== '.space/chats/' + conversation.id + '.md') throw Error('Conversation identity mismatch')
    return () => {
      file.run(path, revision, conversation.title)
      conversation.messages.forEach(({id,text}, index) =>
        message.run(path, conversation.id, id, index, text, fold(text)))
    }
  }
  const parsed = parseMarkdown(text,path)
  const title = basename(path).replace(/\.md$/i, '')
  const first = parsed.headings.find(item => item.depth === 1)
  return () => {
    file.run(path, revision, title)
    // Each line or message is one passage, even if it matches repeatedly.
    // A title from the filename alone has no highlight in the source buffer.
    const foldedTitle = fold(title)
    let hasTitle = first && fold(first.text) === foldedTitle
    for (const match of text.matchAll(/[^\r\n]+/g)) {
      const start = match.index
      const folded = fold(match[0])
      const isTitle = first ? first.lineFrom <= start && first.lineTo > start : !hasTitle && folded === foldedTitle
      if (!first && isTitle) hasTitle = true
      passage.run(path, start, Number(isTitle), match[0], folded)
    }
    if (!hasTitle) passage.run(path, -1, 1, title, foldedTitle)
    for (const item of parsed.headings) heading.run(path, item.from, item.to, item.depth, item.text)
    if (parsed.links.length) indexLinks(path,text,parsed)
    for (const item of parsed.tasks)
      task.run(path, item.box, item.due, Number(item.done), item.heading, JSON.stringify(item))
  }
}

const known = new Map<string,string>()
const skipped = new Set<string>()
let inaccessible = new Set<string>()
const pending = new Set<string>()
let indexing = true
let requested = false
let running = false
let retry = false
let lastProgress = 0

function notify(progress = false) {
  if (progress && performance.now() - lastProgress < 150) return
  lastProgress = performance.now()
  port.postMessage({ changed:true })
}

function coverage(scope: SearchArgs['scope'] = 'all', {folder,note}: TasksArgs = {}): Coverage {
  function includes(path: string) {
    if (scope !== 'all' && scope !== (chat(path) ? 'chats' : csvPath(path) ? 'csv' : 'notes')) return false
    return (!folder || path.startsWith(folder + '/')) && (!note || path === note)
  }
  const paths = [...skipped].filter(includes)
  for (const dir of inaccessible) {
    const chats = dir === '.space' || dir === '.space/chats'
    if (!dir || chats && (scope === 'all' || scope === 'chats') || !chats && scope !== 'chats' &&
        (!folder || folder === dir || folder.startsWith(dir + '/') || dir.startsWith(folder + '/')) &&
        (!note || note.startsWith(dir + '/'))) paths.push(dir || '.')
  }
  let indexed = 0, total = 0
  for (const path of known.keys()) {
    if (!includes(path)) continue
    total++
    if (!skipped.has(path) && !pending.has(path)) indexed++
  }
  for (const path of pending) if (!known.has(path) && includes(path)) total++
  return { partial:indexing || !!paths.length, indexing, indexed, total, skipped:paths.sort() }
}

const stamp = (s: BigIntStats) => [s.dev, s.ino, s.ctimeNs, s.mtimeNs, s.size].join('/')
function version(path: string) {
  const info = lstatSync(join(root,path), { bigint:true, throwIfNoEntry:false })
  return info?.isFile() && info.nlink === 1n ? stamp(info) : undefined
}

function load(path: string, expected: string) {
  const name = join(root,path)
  if (realpathSync(name) !== name) throw Error('Unsafe path')
  const fd = openSync(name, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const info = fstatSync(fd,{ bigint:true })
    if (stamp(info) !== expected) throw Error('File replaced')
    if (csvPath(path) && info.size > csvLimit) throw Error('Oversized CSV')
    return prepare(path,readFileSync(fd))
  } finally { closeSync(fd) }
}

// The scan queues names, never file contents. A synchronous publication and
// the scanner both read the live revision here. No older batch can overwrite it.
function replace(path: string, force: boolean) {
  pending.delete(path)
  let current: string | undefined, insert: (() => void) | undefined
  try {
    current = version(path)
    if (!force && current === known.get(path)) return
    if (current) insert = load(path,current)
    if (version(path) !== current) {
      requested = true
      return
    }
  } catch {
    // Drop stale rows even if the new version is invalid or unreadable.
    current ??= 'unreadable'
    insert = undefined
  }
  remove.run(path)
  skipped.delete(path)
  if (!current) return void known.delete(path)
  known.set(path,current)
  if (insert) insert()
  else skipped.add(path)
}

function publish(paths: string[], force = false) {
  db.exec('BEGIN')
  for (const path of paths) replace(path,force)
  db.exec('COMMIT')
}

const watchers = new Map<string,{ key:string, watcher:FSWatcher }>()
function observe(dir: string, name: string) {
  const info = lstatSync(name)
  const key = info.dev + '/' + info.ino
  const previous = watchers.get(dir)
  if (previous?.key === key) return
  previous?.watcher.close()
  // Non-recursive watchers let us exclude Git and service data entirely.
  // Periodic reconciliation also covers missed events and watcher limits.
  try {
    const watcher = watch(name, (event, child) => {
      if (child?.toLowerCase() === '.git' || dir === '.space' && child && child !== 'chats') return
      if (event === 'change' && child && !source(dir ? dir + '/' + child : child)) return
      requestScan(true)
    })
    watchers.set(dir,{ key, watcher })
    watcher.on('error', () => {
      watcher.close()
      watchers.delete(dir)
      requestScan(true)
    })
  } catch { watchers.delete(dir) }
}

async function discover() {
  const before = new Map(known)
  const found = new Map<string,string>(), dirs = new Set<string>(), failed = new Set<string>()
  const queue = ['']
  let count = 0
  for (const dir of queue) {
    const name = join(root,dir)
    try {
      if (realpathSync(name) !== name) continue
      observe(dir,name)
      dirs.add(dir)
      const entries = readdirSync(name, {withFileTypes:true})
      for (const entry of entries) {
        if (++count % 128 === 0) await yieldBatch()
        if (entry.name.toLowerCase() === '.git' || /[\\\x00-\x1f]/.test(entry.name)) continue
        if (dir === '.space' && entry.name !== 'chats') continue
        const path = dir ? dir + '/' + entry.name : entry.name
        if (incoming(path) || /^\.space$/i.test(path) && path !== '.space') continue
        if (entry.isDirectory() && dir !== '.space/chats') queue.push(path)
        else if (entry.isFile() && source(path)) {
          try {
            const key = version(path)
            if (key) found.set(path,key)
          } catch { found.set(path,'unreadable') }
        }
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') failed.add(dir)
    }
  }
  for (const [dir,{watcher}] of watchers) if (!dirs.has(dir)) {
    watcher.close()
    watchers.delete(dir)
  }
  if ([...failed].some(path => !inaccessible.has(path)) || failed.size !== inaccessible.size) {
    inaccessible = failed
    notify()
  }
  for (const [path,key] of found) if (known.get(path) !== key || retry && skipped.has(path)) pending.add(path)
  // Never read names missing from this inventory through a directory which
  // may now be a symlink. Keep edits received while discovery yielded.
  for (const [path,stamp] of before) {
    if (found.has(path) || known.get(path) !== stamp) continue
    remove.run(path)
    known.delete(path)
    skipped.delete(path)
    indexing = requested = true
  }
}

async function scan() {
  running = true
  while (requested) {
    requested = false
    await discover()
    const force = retry
    retry = false
    if (!pending.size) continue
    indexing = true
    notify(true)
    const paths = [...pending]
    for (let i = 0; i < paths.length; i += 12) {
      await yieldBatch()
      publish(paths.slice(i,i+12).filter(path => pending.has(path)),force)
      notify(true)
    }
    // A second inventory reconciles moves, replacements and missed events
    // during the scan before the first definitive empty result is allowed.
    requested = true
  }
  running = false
  if (indexing) {
    indexing = false
    notify()
  }
}

function requestScan(visible = false) {
  requested = true
  if (visible && !indexing) {
    indexing = true
    notify()
  }
  if (!running) void scan()
}

type Match = {
  path:string, rev:string, title:string, rank:number, start:number, original:string,
  conversation:string, message:string, position:number
}

function excerpt(row: Match, term: string): SearchHit {
  const {path, rev, title, original, conversation, message} = row
  const {begin,end} = matchRange(original,term)
  let left = Math.max(0,begin-60), right = Math.min(original.length,end+100)
  if (left && /[\udc00-\udfff]/.test(original[left])) left--
  if (right < original.length && /[\udc00-\udfff]/.test(original[right])) right++
  const snippet = { path, rev, title, excerpt:original.slice(left,right), highlight:begin-left, length:end-begin }
  if (csvPath(path)) {
    const column = original.slice(0,begin).split('\0').length - 1
    // Keep the offset tied to the visible excerpt when empty cells collapse.
    const before = original.slice(left,begin).replace(/^\0+/,'').replace(/\0+/g,' · ')
    const after = original.slice(end,right).replace(/\0+$/,'').replace(/\0+/g,' · ')
    return { kind:'csv', ...snippet, excerpt:before+original.slice(begin,end)+after,
      highlight:before.length, row:row.position, column }
  }
  const from = row.start < 0 ? 0 : row.start + begin
  const common = { ...snippet, titleMatch:row.rank === 0, from, to:row.start < 0 ? 0 : from + end-begin }
  return conversation ? { kind:'chat', conversation, message, ...common } : { kind:'note', ...common }
}

const matches = db.prepare(`
  SELECT f.rev, f.title, m.* FROM (
    SELECT path, 1-title AS rank, start, 0 AS position, original, NULL AS conversation, NULL AS message
    FROM passages p
    WHERE :scope IN ('all','notes') AND instr(folded,:term)
      AND (start >= 0 OR NOT EXISTS (
        SELECT 1 FROM passages h WHERE h.path=p.path AND h.start>=0 AND h.title AND instr(h.folded,:term)
      ))
    UNION ALL
    SELECT path, 2, 0, position, original, conversation, message
    FROM messages WHERE :scope IN ('all','chats') AND instr(folded,:term)
    UNION ALL
    SELECT path, 3, 0, position, original, NULL, NULL
    FROM records WHERE :scope IN ('all','csv') AND instr(folded,:term)
  ) m JOIN files f ON f.path=m.path
  ORDER BY m.rank, m.path, m.position, m.start LIMIT :limit OFFSET :cursor
`)

function page<T>(items: T[], limit: number, cursor: number, coverage: Coverage) {
  if (items.length <= limit) return { items, coverage }
  return { items:items.slice(0,limit), next:cursor+limit, coverage }
}

function search({query, scope='all', limit=50, cursor=0}: SearchArgs) {
  const term = fold(query)
  const rows = term ? matches.all({scope, term, limit:limit+1, cursor}) : []
  return page(rows.map(row => excerpt(row as Match,term)),limit,cursor,coverage(scope))
}

function links({source,target,limit=50,cursor=0}: LinksArgs) {
  const conditions: string[] = [], values: string[] = []
  if (source) { conditions.push('l.path=?'); values.push(source) }
  if (target) { conditions.push('l.target=?'); values.push(target) }
  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : ''
  const rows = db.prepare('SELECT l.path AS source, f.rev, l.target, l.start AS "from", l.end AS "to", ' +
    'l.excerpt, l.highlight, l.length FROM links l JOIN files f ON f.path=l.path ' +
    where + ' ORDER BY l.path, l.start LIMIT ? OFFSET ?').all(...values,limit+1,cursor)
  return page(rows,limit,cursor,coverage('notes',{note:source}))
}

function tasks(args: TasksArgs) {
  const { folder,note,date,done,heading,limit=50,cursor=0 } = args
  const conditions: string[] = []
  const values: (string | number | null)[] = []
  if (folder) { conditions.push('instr(t.path,?)=1'); values.push(folder + '/') }
  if (note) { conditions.push('t.path=?'); values.push(note) }
  if (date !== undefined) { conditions.push('t.due IS ?'); values.push(date) }
  if (done !== undefined) { conditions.push('t.done=?'); values.push(Number(done)) }
  if (heading !== undefined) { conditions.push('t.heading=?'); values.push(heading) }
  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : ''
  const rows = db.prepare(`SELECT t.path, f.rev, t.task FROM tasks t JOIN files f ON f.path=t.path
    ${where} ORDER BY t.path, t.box LIMIT ? OFFSET ?`).all(...values,limit+1,cursor)
  return page(rows.map(({path,rev,task}) => ({path,rev,...JSON.parse(String(task))})),
    limit,cursor,coverage('notes',args))
}

port.on('message', (request: IndexRequest) => {
  if (request.action === 'update') {
    const paths = request.paths.filter(source)
    if (paths.length) {
      publish(paths,true)
      notify()
    }
    return
  }
  let result
  switch (request.action) {
    case 'retryIndex':
      retry = true
      requestScan(true)
      result = coverage()
      break
    case 'search': result = search(request.args); break
    case 'links': result = links(request.args); break
    case 'tasks': result = tasks(request.args); break
  }
  port.postMessage({id:request.id,result})
})

setInterval(requestScan,3000)
requestScan()
