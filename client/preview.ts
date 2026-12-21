import type { Note } from '../shared/api.ts'
import type { Entry } from '../shared/model.ts'
import type { SpaceWindow } from './window.ts'

// Both CodeMirror and the mention picker can render many candidates. Read
// only visible rows after typing settles, and retain just one line per revision.
const previews = new Map<string, string>()

function firstLine(text: string) {
  return text.slice(0, 2048).split(/\r?\n/).map(line => line.trim())
    .find(line => line && !/^#\s/.test(line))?.slice(0, 180) ?? ''
}

export function fillPreview(app: SpaceWindow, {path, rev}: Entry, node: HTMLElement) {
  if (path.startsWith('.space/')) return
  const draft = app.drafts.get(path)
  if (draft || previews.has(rev)) {
    node.textContent = draft ? firstLine(draft.text) : previews.get(rev)!
    return
  }
  const observer = new IntersectionObserver(([entry]) => {
    if (!node.isConnected) { observer.disconnect(); return }
    if (!entry.isIntersecting) return
    observer.disconnect()
    setTimeout(async () => {
      if (!node.isConnected || !app.link.connected) return
      try {
        const note = await app.link.call<Note>('read', {path})
        if (note.rev !== rev) return
        const line = firstLine(note.text)
        if (previews.size >= 100) previews.delete(previews.keys().next().value!)
        previews.set(rev, line)
        node.textContent = line
      } catch { /* A missing preview must not block link insertion. */ }
    }, 120)
  })
  observer.observe(node)
}
