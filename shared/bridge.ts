import { z } from 'zod'
import { validate } from './api.ts'

const name = z.string().min(1).max(160)
const dictionary = z.record(z.string(),z.unknown())
const binding = z.strictObject({
  name, description:z.string().min(1).max(512),
  action:z.enum(['task','save','move','delete','open']), args:dictionary
})
export type Binding = z.infer<typeof binding>
export const viewState = z.strictObject({
  settings:dictionary, selection:z.unknown(), filters:z.unknown(),
  actions:z.array(binding).max(2000).refine(items => new Set(items.map(item => item.name)).size === items.length)
})
export type ViewState = z.infer<typeof viewState>

const offset = z.int().nonnegative()
const open = z.strictObject({
  path:z.string().min(1).max(4096), selection:z.tuple([offset,offset]).optional()
})

export function ordinaryNote(path: string) {
  if (!/\.md$/i.test(path) || /\.view\.md$/i.test(path) || /^\.space\//i.test(path))
    throw Error('A view can only access ordinary Markdown notes.')
}

// Both user input and assignments resolve a published name on the trusted side.
// The invocation carries no replacement arguments or extra authority.
export function viewOperation({action,args}: Binding) {
  if (action === 'open') {
    const target = open.parse(args)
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
