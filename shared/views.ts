import { z } from 'zod'
import { filters } from './tasks.ts'

export const bundledView = z.enum(['overview','bookshelf','graph'])
export type BundledView = z.infer<typeof bundledView>
export const implementation = z.string().regex(/^(?!(?:tasks|history)$)[a-z0-9][a-z0-9_-]{0,79}$/i)
export const source = z.strictObject({
  api:z.int().positive(), html:z.string(), css:z.string(), js:z.string()
})
export const settings = z.record(z.string(),z.unknown())
export const customView = z.strictObject({
  name:z.string().min(1).max(255), implementation, settings, source:source.optional()
})
export type Source = z.infer<typeof source>
export type CustomView = z.infer<typeof customView>
export type LoadedSource = Source & { rev:string, variants:string[] }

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

export function serializeCustom(view: CustomView) {
  const {source,folder,...settings} = view.settings
  const lines = ['# ' + view.name, '', '- View: ' + view.implementation]
  if (typeof source === 'string') lines.push('- Source: ' + source)
  if (typeof folder === 'string') lines.push('- Folder: ' + folder)
  lines.push('- Settings: ' + JSON.stringify(settings),'')
  return lines.join('\n')
}

export function serializeMetadata(view:CustomView, api = 1) {
  return serializeCustom(view) + '- API: ' + api + '\n'
}

export function parseView(text: string): SavedView | CustomView {
  const lines = text.split(/\r?\n/)
  const fields = new Map<string,string>()
  for (const line of lines.slice(1)) {
    const field = /^- ([^:]+): (.*)$/.exec(line)
    if (!field) continue
    if (fields.has(field[1])) throw Error('Duplicate view setting: ' + field[1])
    fields.set(field[1],field[2])
  }
  const name = lines[0].startsWith('# ') ? lines[0].slice(2) : ''
  if (fields.get('View') !== 'tasks') {
    try {
      const options = settings.parse(JSON.parse(fields.get('Settings') ?? ''))
      for (const [label,key] of [['Source','source'],['Folder','folder']])
        if (fields.has(label)) options[key] = fields.get(label)!
      return customView.parse({name,implementation:fields.get('View'),settings:options})
    } catch { throw Error('Invalid or incompatible view settings') }
  }
  const folder = fields.get('Source')?.replace(/\/$/,'')
  if (!folder) throw Error('A view needs a source folder or ./ for the workspace')
  const result = savedView.safeParse({
    name,
    implementation:fields.get('View'),
    filters:{folder:folder === '.' ? '' : folder, date:fields.get('Due date'),
      status:fields.get('Status'),group:fields.get('Group by')}
  })
  if (!result.success) throw Error('Invalid or incompatible view settings')
  return result.data
}
