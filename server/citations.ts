import { readTranscript, writeTranscript } from '../shared/search.ts'
import { destination, parseMarkdown, patch } from '../shared/markdown.ts'
import { originalDestinations, referenceHandlers } from './files.ts'

export const transcriptPath = (path:string) => /^\.space\/chats\/[A-Za-z0-9_-]+\.md$/.test(path)

// A conversation can reference workspace files. Only structured paths and
// parsed link destinations move. Keep quotations exactly as they were sent.
referenceHandlers.push({
  accepts:transcriptPath,
  repair(path,text,targets,versions) {
    const references:string[] = []
    let chat
    try { chat = readTranscript(text) }
    catch { return {text,references} }
    const saved = versions?.(path,path)
    const previous = saved && readTranscript(saved.previous)
    const current = saved && readTranscript(saved.current)
    const original = new Map(previous?.messages.map(m => [m.id,m]))
    const moved = new Map(current?.messages.map(m => [m.id,m]))
    let changed = false
    const follow = (target:string) => {
      references.push(target)
      if (targets.has(target)) changed = true
      return targets.get(target) ?? target
    }
    if (typeof chat.pin === 'string' && !(previous?.pin === chat.pin && current?.pin === chat.pin))
      chat.pin = follow(chat.pin)
    for (const message of chat.messages) {
      const before = original.get(message.id)
      const after = moved.get(message.id)
      const quote = message.quote
      if (quote && typeof quote === 'object' && 'path' in quote && typeof quote.path === 'string' &&
          !(before && after && JSON.stringify(before.quote) === JSON.stringify(quote) &&
            JSON.stringify(after.quote) === JSON.stringify(quote)))
        quote.path = follow(quote.path)
      let tokens:Map<number,string> | undefined
      const edits = []
      for (const link of parseMarkdown(message.text).links) {
        const to = follow(link.path)
        if (to === link.path) continue
        if (before && after) tokens ??= originalDestinations(
          () => ({previous:before.text,current:after.text}),'','',message.text)
        edits.push({...link,insert:tokens?.get(link.from) ?? destination(link,'',to)})
      }
      if (edits.length) message.text = patch(message.text,edits)
    }
    return {text:changed ? writeTranscript(chat) : text,references}
  }
})
