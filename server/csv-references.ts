import type { CsvLinksArgs, CsvLinksResult } from '../shared/api.ts'
import { csvPath, parseCsv } from '../shared/csv.ts'
import { csvLinks } from '../shared/csv-links.ts'
import { readCsvSource } from './files.ts'
import { rev, type Store } from './store.ts'

// Check the saved tables and targets together. A target can disappear
// without a change to the referring CSV, including during an external edit.
export function csvReferences(store:Store, {source,target,missing,cursor=0,limit=50}:CsvLinksArgs):CsvLinksResult {
  const unavailable:string[] = []
  const paths = source ? [source] : store.filePaths(unavailable).filter(csvPath)
  const targets = new Map<string,boolean>()
  const items:CsvLinksResult['items'] = []
  const skipped:string[] = []
  let matches = 0, indexed = 0
  for (const path of paths) {
    let revision:string, table:ReturnType<typeof parseCsv>
    try {
      const data = readCsvSource(store,path)
      if (!data) throw Error('Missing CSV')
      table = parseCsv(data.toString())
      revision = rev(data)
    } catch {
      skipped.push(path)
      continue
    }
    indexed++
    if (matches > cursor+limit) continue
    for (const link of csvLinks(path,table)) {
      if (target && link.target !== target) continue
      let absent = targets.get(link.target)
      if (absent === undefined) {
        try { absent = !Buffer.isBuffer(store.read(link.target,0)) }
        catch { absent = true }
        targets.set(link.target,absent)
      }
      if (missing !== undefined && missing !== absent) continue
      if (matches++ < cursor) continue
      if (items.length === limit) break
      items.push({source:path,rev:revision,row:link.row,column:link.column,target:link.target,missing:absent})
    }
  }
  for (const path of unavailable) if (!/^\.space(?:\/|$)/i.test(path)) skipped.push(path)
  return {items, next:matches > cursor+limit ? cursor+limit : undefined,
    coverage:{partial:!!skipped.length,indexing:false,indexed,total:indexed+skipped.length,skipped:skipped.sort()}}
}
