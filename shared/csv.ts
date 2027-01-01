import { incoming } from './incoming.ts'

export const csvLimit = 1024 * 1024
const fieldLimit = 100_000
export const csvColumnLimit = 1_000

// Editable and indexed tables share the ordinary workspace boundary of indexedNote.
export function csvPath(path: string) {
  return path.length <= 4096 && path.isWellFormed() && /\.csv$/i.test(path) &&
    !incoming(path) && !/^\.space\//i.test(path) && !/[\\\x00-\x1f]/.test(path) &&
    !path.split('/').some(part => !part || ['.','..','.git'].includes(part.toLowerCase()))
}

export type CsvEdit =
  | {kind:'set', row:number, column:number, value:string}
  | {kind:'updateRow', row:number, changes:{column:number, value:string}[]}
  | {kind:'insertRow', row:number, values:string[]}
  | {kind:'deleteRow', row:number}
  | {kind:'insertColumn', column:number, name:string}
  | {kind:'renameColumn', column:number, name:string}
  | {kind:'deleteColumn', column:number}

type RecordText = {fields:string[], ending:string}

// Editors and patches count each logical line break once. Joining formerly
// separate CR and LF breaks as CRLF would drop a line and shift later offsets.
export function joinCsvText(parts:string[]) {
  let cr = false
  for (const [i,part] of parts.entries()) {
    if (!part) continue
    if (cr && part.startsWith('\n')) parts[i] = '\n' + part
    cr = part.endsWith('\r')
  }
  return parts.join('')
}

function checkSize(text:string) {
  if (text.length > csvLimit || new TextEncoder().encode(text).length > csvLimit)
    throw Error('CSV files can be up to 1 MiB.')
}

function checkShape(height:number, width:number) {
  if (width > csvColumnLimit || height * width > fieldLimit)
    throw Error('CSV tables can have up to 1,000 columns and 100,000 fields including the header.')
}

// Only the first logical record determines the delimiter. A comma in a
// decimal amount in a semicolon file must not affect the interpretation.
function delimiter(text:string) {
  let quoted = false, commas = 0, semicolons = 0
  for (const ch of text) {
    if (ch === '"') quoted = !quoted
    if (quoted) continue
    if (ch === '\n' || ch === '\r') break
    if (ch === ',') commas++
    if (ch === ';') semicolons++
  }
  return semicolons > commas ? ';' : ','
}

// Keep each field in its original spelling, including optional quotes. The
// record endings are distinct from line breaks inside a quoted field.
export function csvRecords(text:string) {
  checkSize(text)
  if (!text.isWellFormed() || text.includes('\0')) throw Error('Expected UTF-8 CSV text.')
  const bom = text.startsWith('\ufeff') ? '\ufeff' : ''
  const sep = delimiter(text)
  const records: RecordText[] = []
  let i = bom.length
  while (i < text.length) {
    const number = records.length + 1
    const offset = i
    const invalid = (message:string) => Object.assign(Error(message),{offset})
    const fields: string[] = []
    for (;;) {
      const start = i
      if (text[i] === '"') {
        i++
        for (;;) {
          const close = text.indexOf('"',i)
          if (close < 0) throw invalid('Missing closing quote in CSV record ' + number + '.')
          i = close + 1
          if (text[i] !== '"') break
          i++
        }
      } else {
        while (i < text.length && text[i] !== sep && text[i] !== '\r' && text[i] !== '\n' && text[i] !== '"') i++
      }
      fields.push(text.slice(start,i))
      checkShape(number,fields.length)
      if (text[i] !== sep) break
      i++
    }
    if (i < text.length && text[i] !== '\r' && text[i] !== '\n')
      throw invalid('Check the quotes in CSV record ' + number + '.')
    if (records.length && fields.length !== records[0].fields.length)
      throw invalid('CSV record ' + number + ' has ' + fields.length + ' fields. Expected ' + records[0].fields.length + '.')
    const ending = text.startsWith('\r\n',i) ? '\r\n' : text[i] ?? ''
    records.push({fields,ending})
    i += ending.length
  }
  return {bom,sep,records}
}

function decode(raw:string) {
  return raw.startsWith('"') ? raw.slice(1,-1).replaceAll('""','"') : raw
}

export function parseCsv(input:string|ReturnType<typeof csvRecords>) {
  const {records} = typeof input === 'string' ? csvRecords(input) : input
  return {header:records[0]?.fields.map(decode) ?? [], rows:records.slice(1).map(row => row.fields.map(decode))}
}

function index(value:number, length:number) {
  if (!Number.isSafeInteger(value) || value < 0 || value >= length) throw Error('CSV position out of bounds.')
  return value
}

const quote = (value:string) => '"' + value.replaceAll('"','""') + '"'

export function csvField(value:string, sep:string, previous?:string, heading = false) {
  if (previous !== undefined && decode(previous) === value) return previous
  const punctuation = heading ? /[,;]/.test(value) : value.includes(sep)
  return previous?.startsWith('"') || punctuation || /["\r\n]/.test(value) ? quote(value) : value
}

export function csvText({bom,sep,records}:ReturnType<typeof csvRecords>) {
  const next = bom + records.map(row => row.fields.join(sep) + row.ending).join('')
  checkSize(next)
  return next
}

export function editCsv(text:string, edit:CsvEdit) {
  const {bom,sep,records} = csvRecords(text)
  const header = records[0]?.fields ?? []
  const width = header.length
  let remaining = csvLimit
  function encode(value:string, previous?:string, heading = false) {
    if (typeof value !== 'string' || value.length > remaining || value.includes('\0') || !value.isWellFormed())
      throw Error('Expected a valid CSV value within the file size limit.')
    remaining -= value.length
    return csvField(value,sep,previous,heading)
  }

  switch (edit.kind) {
    case 'set':
    case 'updateRow': {
      const row = records[index(edit.row,records.length-1)+1]
      const changes = edit.kind === 'set' ? [edit] : edit.changes
      if (!Array.isArray(changes) || !changes.length || changes.length > width)
        throw Error('Expected changes to one or more columns in the row.')
      const seen = new Set<number>()
      for (const {column,value} of changes) {
        const c = index(column,width)
        if (seen.has(c)) throw Error('A CSV edit can change each column only once.')
        seen.add(c)
        row.fields[c] = encode(value,row.fields[c])
      }
      break
    }
    case 'insertRow': {
      const at = index(edit.row,records.length)+1
      if (!Array.isArray(edit.values) || edit.values.length !== width)
        throw Error('A CSV row must have one value per column.')
      checkShape(records.length+1,width)
      const fields = Array.from(edit.values,v => encode(v))
      const previous = records[at-1]
      const ending = previous.ending
      if (!ending) previous.ending = records[0].ending || '\n'
      records.splice(at,0,{fields,ending})
      break
    }
    case 'deleteRow': {
      const at = index(edit.row,records.length-1)+1
      if (!records[at].ending) records[at-1].ending = ''
      records.splice(at,1)
      break
    }
    case 'insertColumn': {
      const at = index(edit.column,width+1)
      checkShape(records.length,width+1)
      if (!records.length) records.push({fields:header,ending:''})
      header.splice(at,0,encode(edit.name,undefined,true))
      for (let r=1;r<records.length;r++) records[r].fields.splice(at,0,'')
      break
    }
    case 'renameColumn': {
      const c = index(edit.column,width)
      header[c] = encode(edit.name,header[c],true)
      break
    }
    case 'deleteColumn': {
      const c = index(edit.column,width)
      if (width === 1) throw Error('Keep at least one CSV column.')
      for (const row of records) row.fields.splice(c,1)
      break
    }
    default: throw Error('Unsupported CSV edit.')
  }

  // A new header can change delimiter detection, or expose a literal BOM.
  // Quote only the fields needed to keep the same record structure.
  if (!bom && header[0].startsWith('\ufeff')) header[0] = quote(header[0])
  if (delimiter(header.join(sep)) !== sep) {
    for (let i=0;i<header.length;i++) {
      if (!header[i].startsWith('"') && /[;,]/.test(header[i])) header[i] = quote(header[i])
    }
  }
  if (header.length === 1) {
    // A single column has no delimiter, so the reader defaults to comma.
    for (const [i,{fields,ending}] of records.entries()) {
      if (fields[0].includes(',') && !fields[0].startsWith('"')) fields[0] = quote(fields[0])
      // An empty final field could disappear or two breaks could fuse into CRLF.
      if (!fields[0] && (!ending || (ending === '\n' && records[i-1]?.ending === '\r'))) fields[0] = '""'
    }
  }
  return csvText({bom,sep,records})
}
