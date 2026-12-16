import { parseQuestion, type Question } from './question.ts'
import { localOutcome, type Outcome, toolResult } from './result.ts'

export interface Provider {
  live: boolean
  read: (question: Question) => Promise<Outcome>
}

export const compare = async (input: unknown, provider: Provider) => {
  const question = parseQuestion(input, provider)
  const outcome = 'error' in question ? localOutcome(question.error) : await provider.read(question)
  return toolResult(outcome, provider.live)
}
