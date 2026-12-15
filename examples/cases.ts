// Hand-calculated expectations for the synthetic reports. No forecast code runs here.
const request = {
  bureau: 'Tokyo',
  category: 'permanent-residence',
  submitted: '2025-02',
  timing: 'mid',
  report: '2025-09',
}

function example(name, fields, expected) {
  return { name, input: { ...request, ...fields }, expected }
}

export const cases = [
  example('later', { report: '2025-08' }, { change: 1, waits: [3, 3], months: ['2025-10', '2025-11'] }),
  example('unchanged', {}, { change: 0, waits: [3, 2], months: ['2025-11', '2025-11'] }),
  example('earlier', { report: '2025-10' }, { change: -1, waits: [2, 0], months: ['2025-11', '2025-10'] }),
  example('new year', { submitted: '2024-02', report: '2025-01' },
    { change: 2, waits: [0, 1], months: ['2024-12', '2025-02'] }),
  example('no prior', { report: '2025-07' }, { reason: 'missing_previous' }),
  example('no current', { report: '2025-11' }, { reason: 'missing_current' }),
  example('different methods', { timing: 'early' }, { reason: 'incompatible_method' }),
  example('stale', { timing: 'late' }, { reason: 'stale_report' }),
  example('incomplete', { submitted: '2025-03' }, { reason: 'partial_release' }),
  example('provider failure', { submitted: '2025-04' }, { reason: 'provider_error' }),
  example('missing year', { submitted: '02' }, { reason: 'submission_required' }),
  example('missing submission', { submitted: undefined }, { reason: 'submission_required' }),
  example('bad month', { submitted: '2025-13' }, { reason: 'unsupported_input' }),
  example('unsupported bureau', { bureau: 'Unknown' }, { reason: 'unsupported_input' }),
  example('unsupported category', { category: 'Unknown' }, { reason: 'unsupported_input' }),
  example('unsupported timing', { timing: 'Unknown' }, { reason: 'unsupported_input' }),
]
