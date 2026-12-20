import { isUtf8 } from 'node:buffer'
import { changeTask, type TaskEdit } from '../shared/markdown.ts'
import { viewPath } from '../shared/views.ts'
import { rev, type Store } from './store.ts'

export function taskPlan(store: Store, args: {path:string,base:string,box:number,edit:TaskEdit}) {
  const {path,base,box,edit} = args
  const data = store.read(path)
  if (!/\.md$/i.test(path) || viewPath(path) || !Buffer.isBuffer(data) || !isUtf8(data) || data.includes(0))
    throw Error('Expected a Markdown note')
  if (rev(data) !== base) throw Error('Task source changed. Refresh the note.')
  const text = data.toString(), next = changeTask(text,box,edit)
  if (text === next) throw Error('Task already has this value.')
  return { edits:[{path,base,data:Buffer.from(next)}] }
}
