import { readTranscript, writeTranscript } from '../shared/search.ts'
import { destination, parseMarkdown, patch } from '../shared/markdown.ts'
import { referenceHandlers } from './files.ts'

export const transcriptPath = (path:string) => /^\.space\/chats\/[A-Za-z0-9_-]+\.md$/.test(path)

// A conversation can reference workspace files. Only structured paths and
// parsed link destinations move. Keep quotations exactly as they were sent.
referenceHandlers.push({
  accepts:transcriptPath,
  repair(path,text,targets) {
    const references:string[] = []
    let chat
    try { chat = readTranscript(text) }
    catch { return {text,references} }
    let changed = false
    const follow = (target:string) => {
      references.push(target)
      if (targets.has(target)) changed = true
      return targets.get(target) ?? target
    }
    if (typeof chat.pin === 'string') chat.pin = follow(chat.pin)
    for (const message of chat.messages) {
      const quote = message.quote
      if (quote && typeof quote === 'object' && 'path' in quote && typeof quote.path === 'string')
        quote.path = follow(quote.path)
      const edits = []
      for (const link of parseMarkdown(message.text).links) {
        const to = follow(link.path)
        if (to !== link.path) edits.push({...link,insert:destination(link,'',to)})
      }
      if (edits.length) message.text = patch(message.text,edits)
    }
    return {text:changed ? writeTranscript(chat) : text,references}
  }
})
