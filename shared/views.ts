import { z } from 'zod'
import { incoming } from './incoming.ts'

export const implementation = z.string().regex(/^(?!history$)[a-z0-9][a-z0-9_-]{0,79}$/i)
export const viewIcon = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/)
export const defaultIcon = 'panels-top-left'
export const source = z.strictObject({
  api:z.int().positive(), html:z.string(), css:z.string(), js:z.string()
})
export const settings = z.record(z.string(),z.unknown())
export const customView = z.strictObject({
  name:z.string().min(1).max(255), implementation, settings, icon:viewIcon.optional(),
  viewName:z.string().min(1).max(255).optional(), source:source.optional(),
  installationError:z.string().optional()
})
export type Source = z.infer<typeof source>
export type CustomView = z.infer<typeof customView>
export type LoadedSource = Source & { rev:string, variants:string[] }

export const viewPath = (path: string) => /\.view\.md$/i.test(path) && !incoming(path)
export const viewName = (path: string) => path.split('/').at(-1)!.replace(/\.view\.md$/i,'')

export function serializeCustom(view: CustomView) {
  return ['- View: ' + view.implementation, '- Settings: ' + JSON.stringify(view.settings), ''].join('\n')
}

export function serializeMetadata(view:CustomView, api = 1) {
  return ['# ' + view.name, '', '- API: ' + api, '- Icon: ' + (view.icon ?? defaultIcon),
    '- Settings: ' + JSON.stringify(view.settings), ''].join('\n')
}

function fields(text:string) {
  const values = new Map<string,string>()
  for (const line of text.split(/\r?\n/)) {
    const field = /^- ([^:]+): ([^\r\n]*)$/.exec(line)
    if (!field) continue
    if (values.has(field[1])) throw Error('Duplicate view setting: ' + field[1])
    values.set(field[1],field[2])
  }
  return values
}

export function parseView(path:string, text:string):CustomView {
  const values = fields(text)
  try {
    return customView.parse({
      name:viewName(path), implementation:values.get('View'), settings:JSON.parse(values.get('Settings') ?? '')
    })
  } catch { throw Error('Invalid or incompatible view settings') }
}

export function parseMetadata(id:string, text:string):CustomView {
  const values = fields(text)
  if (values.get('API') !== '1') throw Error('Unsupported Space API version. Expected 1.')
  const name = /^# ([^\r\n]+)/.exec(text)?.[1].trim()
  return customView.parse({
    name, implementation:id, icon:viewIcon.parse(values.get('Icon')), settings:JSON.parse(values.get('Settings') ?? '')
  })
}
