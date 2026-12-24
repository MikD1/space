import { z } from 'zod'
import { openTarget, validate } from './api.ts'
import { indexedNote } from './search.ts'

const name = z.string().min(1).max(160)
const dictionary = z.record(z.string(),z.unknown())
const empty = z.strictObject({})
const binding = z.strictObject({
  name, description:z.string().min(1).max(512),
  action:z.enum(['task','save','move','delete','open','openDefault','restoreSettings','retryIndex']), args:dictionary
})
export type Binding = z.infer<typeof binding>
export const viewState = z.strictObject({
  settings:dictionary, selection:z.unknown(), filters:z.unknown(),
  actions:z.array(binding).max(2000).refine(items => new Set(items.map(item => item.name)).size === items.length)
})
export type ViewState = z.infer<typeof viewState>
export type ViewContext = {
  name:string
  viewName:string
  builtIn:boolean
  saved:boolean
  opened:{path:string,selection?:[number,number]}|null
}

export function ordinaryNote(path: string) {
  if (!indexedNote(path)) throw Error('A view can only access ordinary Markdown notes.')
}

// Both user input and assignments resolve a published name on the trusted side.
// The invocation carries no replacement arguments or extra authority.
export function viewOperation({action,args}: Binding) {
  if (action === 'openDefault' || action === 'restoreSettings' || action === 'retryIndex')
    return {action,args:empty.parse(args)}
  if (action === 'open') {
    const target = openTarget.parse(args)
    ordinaryNote(target.path)
    return {action, args:target}
  }
  const request = validate(action,args)
  switch (request.action) {
    case 'move':
      ordinaryNote(request.args.to)
      break
    case 'save': case 'task': case 'delete':
      break
    default: throw Error('Unsupported view action.')
  }
  ordinaryNote(request.args.path)
  return request
}
