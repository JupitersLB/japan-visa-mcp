import { apiResponse } from './api-response.ts'
import { matchesRequest, type Expected } from './evidence.ts'
import { limitLiveReads } from './live-limits.ts'
import type { Answer, Provider } from './provider.ts'
import { serviceCode, type Question } from './question.ts'

export const liveEndpoint = 'https://www.jpvisapredict.com/api/predictions/compare'
export const fixtureEndpoint = 'https://synthetic.invalid/predictions/compare'

type Reply = Pick<Response, 'status' | 'json'> & { redirected?: boolean }
export type Send = (request: Request) => Reply | Promise<Reply>

interface Options {
  live?: boolean
  send: Send
  now?: () => number
  elapsed?: () => number
}

// Bind the route, freshness policy and transport once, outside the tool arguments.
export function createProvider({ live = false, send, now = Date.now, elapsed }: Options): Provider {
  function read(question: Question) {
    const { group, timingDefaulted, requestedBasis, report } = question
    const expected = {
      location: serviceCode(group.bureau),
      application_type: serviceCode(group.category),
      submitted_from: group.submitted,
      submission_timing: group.timing,
    }
    const url = new URL(live ? liveEndpoint : fixtureEndpoint)
    url.search = new URLSearchParams({ ...expected, basis: requestedBasis }).toString()
    if (timingDefaulted) url.searchParams.delete('submission_timing')
    if (report !== undefined) url.searchParams.set('reporting_month', report)

    return requestComparison(url, { ...question, group: expected, live }, send, now)
  }

  return { live, read: live ? limitLiveReads(read, elapsed) : read }
}

async function requestComparison(
  url: URL, expected: Expected, send: Send, now: () => number,
): Promise<Answer> {
  let reply
  try {
    reply = await send(new Request(url, { redirect: 'error', credentials: 'omit' }))
    if (reply.status !== 200 || reply.redirected) return { error: 'provider_error' }
  } catch {
    return { error: 'provider_error' }
  }

  let body: unknown
  try {
    body = await reply.json()
  } catch {
    // Neither decoder errors nor upstream content belong in the tool's answer.
    return { error: 'invalid_response' }
  }
  const parsed = apiResponse.safeParse(body)
  if (!parsed.success || !matchesRequest(parsed.data, expected, now())) return { error: 'invalid_response' }
  return parsed.data
}
