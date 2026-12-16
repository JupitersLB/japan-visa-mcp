// Preloaded only by the live stdio tests. Substitute the HTTP service inside the child process.
import assert from 'node:assert/strict'

let requests = 0
globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input)
  assert.equal(++requests, 1)
  assert.equal(url.origin + url.pathname, 'https://www.jpvisapredict.com/api/predictions/compare')
  assert.equal(options?.method, 'GET')
  assert.equal(options?.credentials, 'omit')
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    location: 'tokyo', application_type: 'permanent_residence', submitted_from: '2025-02',
    basis: 'published', reporting_month: '2025-09',
  })
  return Response.json({
    status: 'unavailable', requested_basis: 'published', resolved_basis: null,
    group: {
      location: 'tokyo', application_type: 'permanent_residence',
      submitted_from: '2025-02', submission_timing: 'mid',
    },
    timing_defaulted: true, previous_reporting_month: '2025-08', current_reporting_month: '2025-09',
    previous: null, current: null, fallback_reason: null, limitations: ['group_estimate_only'],
    reason: 'missing_published_history', reason_params: { reporting_month: '2025-08' },
  })
}
