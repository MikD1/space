import { z } from 'zod'
import { filters } from './tasks.ts'

export const savedView = z.strictObject({
  name:z.string().min(1),
  implementation:z.literal('tasks'),
  filters
})
export type SavedView = z.infer<typeof savedView>
export const viewPath = (path: string) => /\.view\.md$/i.test(path)
export const viewName = (path: string) => path.split('/').at(-1)!.replace(/\.view\.md$/i,'')

export function serializeView({name,implementation,filters}: SavedView) {
  return [
    '# ' + name, '', '- View: ' + implementation,
    '- Source: ' + (filters.folder ? filters.folder + '/' : './'),
    '- Due date: ' + filters.date,
    '- Status: ' + filters.status,
    '- Group by: ' + filters.group, ''
  ].join('\n')
}

export function parseView(text: string): SavedView {
  const lines = text.split(/\r?\n/)
  const fields = new Map<string,string>()
  for (const line of lines.slice(1)) {
    const field = /^- ([^:]+): (.*)$/.exec(line)
    if (!field) continue
    if (fields.has(field[1])) throw Error('Duplicate view setting: ' + field[1])
    fields.set(field[1],field[2])
  }
  const folder = fields.get('Source')?.replace(/\/$/,'')
  if (!folder) throw Error('A view needs a source folder or ./ for the workspace')
  const result = savedView.safeParse({
    name:lines[0].startsWith('# ') ? lines[0].slice(2) : '',
    implementation:fields.get('View'),
    filters:{folder:folder === '.' ? '' : folder, date:fields.get('Due date'),
      status:fields.get('Status'),group:fields.get('Group by')}
  })
  if (!result.success) throw Error('Invalid or incompatible view settings')
  return result.data
}
