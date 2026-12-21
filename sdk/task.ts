import type { TasksResult } from '../shared/search.ts'

export type TaskItem = TasksResult['items'][number]

// Built-in and custom rows operate on exactly the same Markdown line.
export function taskControls(item: TaskItem) {
  const {done, text, from, to} = item
  return {
    label: (done ? 'Reopen ' : 'Complete ') + (text || 'Untitled task'),
    toggle: {done: !done},
    source: [from, to] as [number, number]
  }
}
