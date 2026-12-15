// Hand-calculated expectations for the synthetic reports. No forecast code runs here.
const request = {
  bureau: 'Tokyo',
  category: 'permanent-residence',
  submitted: '2025-02',
  timing: 'mid',
  report: '2025-09',
}

export interface Estimate {
  change: number
  waits: [number, number]
  months: [string, string]
  report?: string
  basis?: 'published' | 'reconstructed'
  fallback?: 'incompatible_model_versions' | 'missing_published_history'
}

type Fields = Partial<typeof request> & { basis?: 'published' | 'reconstructed' | 'auto' }

function example(name: string, fields: Fields, expected: Estimate | { reason: string }) {
  return { name, input: { ...request, ...fields }, expected }
}

export const cases = [
  example('later', { report: '2025-08' }, { change: 1, waits: [3, 3], months: ['2025-10', '2025-11'] }),
  example('unchanged', {}, { change: 0, waits: [3, 2], months: ['2025-11', '2025-11'] }),
  example('earlier', { submitted: '2025-05', report: '2025-10' },
    { change: -1, waits: [3, 1], months: ['2025-12', '2025-11'] }),
  example('new year', { submitted: '2024-02', report: '2025-01' },
    { change: 2, waits: [1, 2], months: ['2025-01', '2025-03'] }),
  example('latest published', { timing: undefined, report: undefined },
    { change: -1, waits: [4, 2], months: ['2026-05', '2026-04'], report: '2026-02' }),
  example('published only', { basis: 'published', report: '2026-02' },
    { change: -1, waits: [4, 2], months: ['2026-05', '2026-04'] }),
  example('reconstructed only', { basis: 'reconstructed', report: '2026-02' },
    { change: 0, waits: [3, 2], months: ['2026-04', '2026-04'], basis: 'reconstructed' }),
  example('version fallback', { report: '2026-01' },
    {
      change: 1, waits: [3, 3], months: ['2026-03', '2026-04'],
      basis: 'reconstructed', fallback: 'incompatible_model_versions',
    }),
  example('archive fallback', { report: '2025-12' },
    {
      change: 0, waits: [4, 3], months: ['2026-03', '2026-03'],
      basis: 'reconstructed', fallback: 'missing_published_history',
    }),
  example('published versions differ', { report: '2026-01', basis: 'published' },
    { reason: 'incompatible_model_versions' }),
  example('published unavailable', { report: '2025-12', basis: 'published' }, { reason: 'missing_published_history' }),
  example('replay unavailable', { report: '2025-08', basis: 'reconstructed' }, { reason: 'incomplete_evidence' }),
  example('cleared', { submitted: '2024-12' }, { reason: 'already_cleared' }),
  example('submitted after prior', { submitted: '2025-09' }, { reason: 'not_yet_submitted' }),
  example('no prior', { report: '2025-07' }, { reason: 'missing_previous_report' }),
  example('no current', { report: '2025-11' }, { reason: 'missing_current_report' }),
  example('different methods', { timing: 'early' }, { reason: 'incompatible_methods' }),
  example('stale', { timing: 'late', report: undefined }, { reason: 'stale_evidence' }),
  example('incomplete', { submitted: '2025-03' }, { reason: 'incomplete_evidence' }),
  example('provider failure', { submitted: '2025-04' }, { reason: 'provider_error' }),
  example('missing year', { submitted: '02' }, { reason: 'submission_required' }),
  example('missing submission', { submitted: undefined }, { reason: 'submission_required' }),
  example('bad month', { submitted: '2025-13' }, { reason: 'unsupported_input' }),
  example('unsupported bureau', { bureau: 'Unknown' }, { reason: 'unsupported_input' }),
  example('unsupported category', { category: 'Unknown' }, { reason: 'unsupported_input' }),
  example('unsupported timing', { timing: 'Unknown' }, { reason: 'unsupported_input' }),
]
