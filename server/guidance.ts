import { isUtf8 } from 'node:buffer'
import { readFileSync } from 'node:fs'
import { preferencePath, skillName } from '../shared/agent.ts'
import type { Store } from './store.ts'

export const corePath = 'guidance/instructions.md'

export function coreInstructions() {
  return readFileSync(new URL('../'+corePath,import.meta.url),'utf8')
}

function preferences(store:Store) {
  const path = preferencePath
  const data = store.read(path,65537)
  if (data === null) return
  if (!Buffer.isBuffer(data) || data.length > 65536 || !isUtf8(data) || data.includes(0))
    throw Error('Check '+path+' (UTF-8 text up to 64 KiB).')
  const text = data.toString()
  if (text.trim()) return {path,text}
}

// Only explicit metadata or a leading title is part of the catalog.
// Never use the first paragraph of a procedure as its description.
function description(header:string) {
  const lines = header.trimStart().split(/\r?\n/)
  if (lines[0] === '---') {
    const end = lines.indexOf('---',1)
    if (end < 0) return
    const field = lines.slice(1,end).find(line => line.startsWith('description:'))
    const summary = field?.slice('description:'.length).trim()
    if (summary) return summary.slice(0,240).toWellFormed()
    lines.splice(0,end+1)
  }
  const title = lines.find(line => line.trim())?.match(/^#\s+(.+)/)?.[1].trim()
  return title?.slice(0,240).toWellFormed() || undefined
}

export function workspaceGuidance(store:Store) {
  const instructions = preferences(store)
  const skills = []
  for (const {path,dir,rev} of store.tree()) {
    const name = skillName(path)
    if (!name || dir || rev === 'unreadable') continue
    const header = store.read(path,4096)
    if (Buffer.isBuffer(header)) skills.push({name,path,description:description(header.toString())})
  }
  return {instructions,skills}
}
