import { apiResponse } from './api-response.ts'
import { matchesRequest } from './evidence.ts'
import { defaultTiming } from './fields.ts'

export const liveEndpoint = 'https://www.jpvisapredict.com/api/predictions/compare'
const fixtureEndpoint = 'https://synthetic.invalid/predictions/compare'

// The transport is injected. The request can select only one of these two origins.
export async function requestComparison(input, fetchResponse) {
  const expected = {
    location: input.location ?? 'tokyo',
    application_type: input.application_type ?? 'permanent_residence',
    submitted_from: input.submitted,
    submission_timing: input.timing ?? defaultTiming,
  }
  const url = new URL(input.live ? liveEndpoint : fixtureEndpoint)
  url.search = new URLSearchParams({ ...expected, basis: input.basis })
  if (input.timing === undefined) url.searchParams.delete('submission_timing')
  if (input.report !== undefined) url.searchParams.set('reporting_month', input.report)

  let reply
  try {
    reply = await fetchResponse(new Request(url, { redirect: 'error', credentials: 'omit' }))
    if (reply.status !== 200 || reply.redirected) return { error: 'provider_error' }
  } catch {
    return { error: 'provider_error' }
  }
  try {
    const parsed = apiResponse.safeParse(await reply.json())
    if (parsed.success && matchesRequest(parsed.data, expected, input, Date.now())) return parsed.data
  } catch {
    // Neither decoder errors nor upstream content belong in the tool's answer.
  }
  return { error: 'invalid_response' }
}
