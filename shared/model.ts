export type Entry = {
  path:string, dir:boolean, rev:string,
  size?:number, mtimeMs?:number, unavailable?:boolean
}
export type Edit = { path: string, base: string, data: Buffer | null | 'dir' }
export type Move = { from: string, to: string }
export type Change = {
  id: string
  op: string
  hash: string
  time: string
  origin: string
  action: string
  paths: string[]
  assignment?: string
  attempt?: string
  effect?: string
  savedRev?: string
  incoming?: true
  implementation?: string
  variants?: string[]
  moves?: Move[]
  dirsBefore?: string[]
  dirsAfter?: string[]
  inverse?: string
  group?: string
  members?: string[]
  kept?: boolean
  hidden?: boolean
}
export type Row = Change & {
  commit: string
  state: 'Applied' | 'Undone' | 'Kept'
  redoGroup?: string
  currentPaths?: string[]
}
