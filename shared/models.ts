import { z } from 'zod'

// Persist only the two identifiers. Labels and available levels belong to the
// current connection and can change when a workspace moves to another account.
const model = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/)
const effort = z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/)
export const modelChoice = z.strictObject({model,effort})
export type ModelChoice = z.infer<typeof modelChoice>
export const agentModel = z.strictObject({
  model, displayName:z.string().trim().min(1).max(160), isDefault:z.boolean(),
  defaultEffort:effort, efforts:z.array(effort)
})
export type AgentModel = z.infer<typeof agentModel>

export function defaultChoice(models:AgentModel[]):ModelChoice|undefined {
  const entry = models.find(item => item.isDefault)
  if (entry) return {model:entry.model,effort:entry.defaultEffort}
}

export function sameChoice(a?:ModelChoice|null,b?:ModelChoice|null) {
  return a?.model === b?.model && a?.effort === b?.effort
}

export function supportsChoice(models:AgentModel[], choice:ModelChoice) {
  return models.some(item => item.model === choice.model && item.efforts.includes(choice.effort))
}

export function requireChoice(models:AgentModel[], choice:ModelChoice) {
  if (!supportsChoice(models,choice))
    throw Error('This model or reasoning level is unavailable. Reconnect Codex or change the selection in Chat or Settings.')
  return choice
}
