import { Worker } from 'node:worker_threads'
import { linksArgs, searchArgs, tasksArgs, type Coverage, type LinksArgs, type LinksResult, type SearchArgs, type SearchResult,
  type TasksArgs, type TasksResult } from '../shared/search.ts'

export type IndexRequest =
  | { action: 'update', paths: string[] }
  | { id: number, action: 'search', args: SearchArgs }
  | { id: number, action: 'links', args: LinksArgs }
  | { id: number, action: 'tasks', args: TasksArgs }
  | { id: number, action: 'retryIndex' }

type Pending = { resolve: (value: unknown) => void, reject: (error: Error) => void }

export class SearchIndex {
  private root: string
  private notify: () => void
  private worker?: Worker
  private counter = 0
  private pending = new Map<number, Pending>()
  private restart?: NodeJS.Timeout
  private closed = false

  constructor(root: string, notify = () => {}) {
    this.root = root
    this.notify = notify
    this.start()
  }

  private start() {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), {
      workerData: this.root,
      execArgv: []
    })
    this.worker = worker
    worker.on('message', ({ id, result }) => {
      if (this.closed) return
      if (!id) return this.notify()
      this.pending.get(id)?.resolve(result)
      this.pending.delete(id)
    })
    worker.on('error', error => console.error('Rebuilding search index', error))
    worker.once('exit', () => {
      this.worker = undefined
      for (const { reject } of this.pending.values()) reject(Error('Search interrupted. Retry the query.'))
      this.pending.clear()
      if (this.closed) return
      // An interrupted update never changes the fate of a committed edit.
      // The new worker observes the current files before answering queries.
      this.restart = setTimeout(() => this.start(), 250)
      this.notify()
    })
  }

  update(paths: string[]) {
    this.worker?.postMessage({ action: 'update', paths } satisfies IndexRequest)
  }

  execute(action: 'search', args: SearchArgs): Promise<SearchResult>
  execute(action: 'links', args: LinksArgs): Promise<LinksResult>
  execute(action: 'tasks', args: TasksArgs): Promise<TasksResult>
  execute(action: 'retryIndex', args: unknown): Promise<Coverage>
  execute(action: string, args: unknown): Promise<unknown>
  async execute(action: string, args: unknown) {
    if (this.closed) throw Error('Index closed')
    const id = ++this.counter
    let request: IndexRequest
    switch (action) {
      case 'search': request = { id, action, args: searchArgs.parse(args) }; break
      case 'links': request = { id, action, args: linksArgs.parse(args) }; break
      case 'tasks': request = { id, action, args: tasksArgs.parse(args) }; break
      case 'retryIndex': request = { id, action }; break
      default: throw Error('Unknown index action')
    }
    const worker = this.worker
    if (!worker) {
      const coverage: Coverage = { partial:true, indexing:true, indexed:0, total:0, skipped:[] }
      return action === 'retryIndex' ? coverage : { coverage, items:[] }
    }
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      worker.postMessage(request)
    })
  }

  async close() {
    this.closed = true
    clearTimeout(this.restart)
    await this.worker?.terminate()
  }
}
