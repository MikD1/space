import { z } from 'zod'
import { incoming } from './incoming.ts'

// The cursor advances within a single query. A live refresh starts at zero.
export const resultPage = {
  limit: z.int().min(1).max(200).optional(),
  cursor: z.int().nonnegative().optional().describe(
    'For complete results, pass next as cursor until absent. Check coverage.partial separately for incomplete indexing or skipped files.'
  )
}
const path = z.string().min(1).max(4096)
const offset = z.int().nonnegative()
export const coverage = z.strictObject({
  partial: z.boolean(), indexing: z.boolean(),
  indexed: offset, total: offset, skipped: z.array(z.string())
})
export const searchArgs = z.strictObject({
  query: z.string().max(256).regex(/^[^\0]*$/), scope: z.enum(['notes','chats','csv','all']).optional(), ...resultPage
})
const reference = { path, rev: z.string() }
const id = z.string().regex(/^[A-Za-z0-9_-]{1,160}$/)
const snippet = {
  ...reference, title: z.string(), excerpt: z.string(), highlight: offset, length: offset
}
const passage = { ...snippet, titleMatch: z.boolean(), from: offset, to: offset }
const hit = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('note'), ...passage }),
  z.strictObject({ kind: z.literal('chat'), ...passage, conversation: id, message: id }),
  z.strictObject({ kind: z.literal('csv'), ...snippet, row: offset, column: offset })
])
export const searchResult = z.strictObject({ items: z.array(hit), coverage, next: offset.optional() })

// Use the index's ordinary-note boundary even for targets that do not exist yet.
export function indexedNote(path: string) {
  return path.length <= 4096 && path.isWellFormed() && /\.md$/i.test(path) && !/\.view\.md$/i.test(path) &&
    !incoming(path) && !/^\.space\//i.test(path) && !/[\\\x00-\x1f]/.test(path) &&
    !path.split('/').some(part => !part || ['.','..','.git'].includes(part.toLowerCase()))
}
const notePath = path.refine(indexedNote)
export const linksArgs = z.strictObject({
  source: notePath.optional(), target: notePath.optional(), ...resultPage
})
export const linksResult = z.strictObject({
  items: z.array(z.strictObject({
    source: notePath, rev: z.string(), target: notePath, from: offset, to: offset,
    excerpt: z.string(), highlight: offset, length: offset
  })), coverage, next: offset.optional()
})
export const tasksArgs = z.strictObject({
  folder: z.string().max(4096).optional(), date: z.string().nullable().optional(),
  done: z.boolean().optional(), note: path.optional(), heading: z.string().optional(), ...resultPage
})
export const tasksResult = z.strictObject({
  items: z.array(z.strictObject({
    ...reference, box: offset, from: offset, to: offset, dateFrom: offset, dateTo: offset,
    text: z.string(), heading: z.string(), done: z.boolean(), due: z.string().nullable()
  })), coverage, next: offset.optional()
})
export type SearchArgs = z.infer<typeof searchArgs>
export type SearchResult = z.infer<typeof searchResult>
export type SearchHit = z.infer<typeof hit>
export type LinksArgs = z.infer<typeof linksArgs>
export type LinksResult = z.infer<typeof linksResult>
export type TasksArgs = z.infer<typeof tasksArgs>
export type TasksResult = z.infer<typeof tasksResult>
export type Coverage = z.infer<typeof coverage>

export const fold = (text: string) => text.toLowerCase().replaceAll('ё','е').replaceAll('ς','σ')

// Most case folds preserve UTF-16 offsets. Map exceptional expansions such
// as capital dotted I back to complete code points in the original passage.
export function matchRange(original:string, term:string) {
  const folded = fold(original)
  let begin = folded.indexOf(term), end = begin + term.length
  if (begin < 0) return {begin, end:begin}
  if (folded.length !== original.length) {
    let source = 0, index = 0
    for (const char of original) {
      const next = index + fold(char).length
      if (index <= begin && begin < next) begin = source
      source += char.length
      if (next >= end) { end = source; break }
      index = next
    }
  }
  return {begin, end}
}

// Only Space's own Markdown transcripts are indexed. Preserve extra fields
// (e.g. quotes and assignment references) without indexing their metadata.
const message = z.looseObject({ id, role: z.enum(['user','assistant']), text: z.string() })
export const transcript = z.looseObject({
  id, title: z.string().regex(/^[^\r\n]+$/), messages: z.array(message)
}).refine(value => new Set(value.messages.map(item => item.id)).size === value.messages.length)
export type Transcript = z.infer<typeof transcript>

export function writeTranscript(value: Transcript) {
  const { title, messages, ...meta } = transcript.parse(value)
  const blocks = messages.map(({ role, text, ...fields }) => {
    const author = role === 'user' ? 'User' : 'Assistant'
    return '## ' + author + '\n<!-- space-message ' + JSON.stringify(fields) + ' -->\n\n' +
      text.split('\n').map(line => '> ' + line).join('\n')
  })
  return ['# ' + title + '\n<!-- space-chat ' + JSON.stringify(meta) + ' -->', ...blocks].join('\n\n') + '\n'
}

export function readTranscript(text: string): Transcript {
  // A quoted body cannot inject a new message, even if it quotes a transcript.
  const [header, ...blocks] = text.replace(/\n$/, '').split('\n\n## ')
  const match = /^# ([^\r\n]+)\n<!-- space-chat (.+) -->$/.exec(header)
  if (!match) throw Error('Invalid Space conversation')
  const messages = blocks.map(block => {
    const parts = /^(User|Assistant)\n<!-- space-message (.+) -->\n\n([\s\S]*)$/.exec(block)
    if (!parts) throw Error('Invalid Space message')
    const lines = parts[3].split('\n')
    if (!lines.every(line => line.startsWith('> '))) throw Error('Expected a quoted message')
    return { ...JSON.parse(parts[2]), role: parts[1] === 'User' ? 'user' : 'assistant',
      text: lines.map(line => line.slice(2)).join('\n') }
  })
  return transcript.parse({ ...JSON.parse(match[2]), title: match[1], messages })
}
