import type { Provider } from './provider.ts'
import { parseQuestion } from './question.ts'
import { localOutcome, toOutcome, toolResult } from './result.ts'

export async function compare(input: unknown, provider: Provider) {
  const { live } = provider
  const question = parseQuestion(input, { live })
  if ('error' in question) return toolResult(localOutcome(question.error), live)

  const answer = await provider.read(question)
  return toolResult(toOutcome(question, answer, live), live)
}
