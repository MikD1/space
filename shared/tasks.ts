import { z } from 'zod'
import { addDays } from './markdown.ts'
import type { TasksArgs } from './search.ts'

export const filters = z.strictObject({
  folder: z.string().max(4096),
  date: z.enum(['Today','Tomorrow','Any date','No due date']),
  status: z.enum(['Open','Completed','All tasks']),
  group: z.enum(['Note','Due date','Heading'])
})
export type Filters = z.infer<typeof filters>
export const defaults: Filters = {folder:'',date:'Today',status:'Open',group:'Note'}

export const taskEdit = z.union([
  z.strictObject({done:z.boolean()}),
  z.strictObject({due:z.iso.date().nullable()}),
  z.strictObject({postpone:z.literal(true)})
])
export const taskQuery = z.strictObject({
  filters, timezone:z.string().min(1).max(128), now:z.iso.datetime({offset:true}).optional(),
  note:z.string().min(1).max(4096).optional(), heading:z.string().optional(),
  due:z.iso.date().optional().describe('Exact calendar date when filters.date is Any date'),
  cursor:z.int().nonnegative().optional(), limit:z.int().positive().max(200).optional()
})

export function todayIn(timezone: string, instant: Date | string = new Date()) {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone:timezone, calendar:'gregory', year:'numeric', month:'2-digit', day:'2-digit'
  })
  const parts = Object.fromEntries(format.formatToParts(new Date(instant)).map(part => [part.type,part.value]))
  return [parts.year.padStart(4,'0'),parts.month,parts.day].join('-')
}

export function asQuery({filters,timezone,now,due,...page}: z.infer<typeof taskQuery>): TasksArgs {
  const today = todayIn(timezone,now)
  if (due && filters.date !== 'Any date') throw Error('Use Any date to query an exact date')
  return {
    ...page, folder:filters.folder || undefined,
    done:filters.status === 'All tasks' ? undefined : filters.status === 'Completed',
    date:filters.date === 'Today' ? today : filters.date === 'Tomorrow' ? addDays(today) :
      filters.date === 'No due date' ? null : due
  }
}
