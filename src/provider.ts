import type { ApiResponse } from './api-response.ts'
import type { localErrors } from './fields.ts'
import type { Question } from './question.ts'

export type Answer = ApiResponse | { error: keyof typeof localErrors }

export interface Provider {
  live: boolean
  read: (question: Question) => Promise<Answer>
}
