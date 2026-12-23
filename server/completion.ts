import { z } from 'zod'

const key = z.string().regex(/^[A-Za-z0-9_-]{1,160}$/)

// Only these fields can enter a completion in the Git log. Request context,
// partial responses and confirmation credentials belong to the running job.
export const completedAssignment = z.strictObject({
  id: key,
  attempt: key,
  conversation: key.optional(),
  time: z.string(),
  status: z.literal('done'),
  hash: z.string(),
  changes: z.array(key),
  unsolicited: z.array(key),
  processed: z.array(z.strictObject({path: z.string(), rev: z.string()})).optional()
})
export type CompletedAssignment = z.infer<typeof completedAssignment>
