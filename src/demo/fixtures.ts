// Invented counts and forecasts for the offline Tokyo permanent residence examples.
export const latestReport = '2026-02'
export const cleared = { median: '2025-08', wait: 0 }

export interface Forecast {
  report: string
  median: string
  wait: number
  low?: string
  high?: string
}

export interface Pair {
  before: Forecast
  after: Forecast
  changeMonths: number
  direction: 'earlier' | 'unchanged' | 'later'
  publishedProblem?: 'incompatible_model_versions' | 'missing_published_history'
}

type Observed = { received: number, processed: number, pending: number }
type ByMonth<T> = Partial<Record<string, T>>

export const observedByReport: ByMonth<Observed> = {
  '2024-12': { received: 62, processed: 71, pending: 321 },
  '2025-01': { received: 69, processed: 74, pending: 316 },
  '2025-07': { received: 73, processed: 58, pending: 438 },
  '2025-08': { received: 81, processed: 57, pending: 462 },
  '2025-09': { received: 77, processed: 82, pending: 457 },
  '2025-10': { received: 71, processed: 91, pending: 437 },
  '2025-11': { received: 78, processed: 90, pending: 425 },
  '2025-12': { received: 79, processed: 81, pending: 423 },
  '2026-01': { received: 81, processed: 82, pending: 422 },
  '2026-02': { received: 80, processed: 87, pending: 415 },
}

const july = { report: '2025-07', median: '2025-10', wait: 3, low: '2025-09', high: '2025-12' }
const august = { report: '2025-08', median: '2025-11', wait: 3, low: '2025-10', high: '2026-01' }
const september = { report: '2025-09', median: '2025-11', wait: 2, low: '2025-10', high: '2025-12' }
const october = { report: '2025-10', median: '2025-11', wait: 1, low: '2025-10', high: '2025-12' }
const decemberReplay = { report: '2025-12', median: '2026-03', wait: 3, low: '2026-02', high: '2026-04' }
const januaryReplay = { report: '2026-01', median: '2026-04', wait: 3, low: '2026-03', high: '2026-06' }
const february = { report: '2026-02', median: '2026-04', wait: 2, low: '2026-03', high: '2026-05' }

export const publishedByReport: ByMonth<Pair> = {
  '2025-08': { before: july, after: august, changeMonths: 1, direction: 'later' },
  '2025-09': { before: august, after: september, changeMonths: 0, direction: 'unchanged' },
  '2025-10': { before: september, after: october, changeMonths: 0, direction: 'unchanged' },
  '2026-02': {
    before: { report: '2026-01', median: '2026-05', wait: 4, low: '2026-03', high: '2026-06' },
    after: february, changeMonths: -1, direction: 'earlier',
  },
}

export const reconstructedByReport: ByMonth<Pair> = {
  '2025-09': { before: august, after: september, changeMonths: 0, direction: 'unchanged' },
  '2025-12': {
    before: { report: '2025-11', median: '2026-03', wait: 4 }, after: decemberReplay,
    changeMonths: 0, direction: 'unchanged',
  },
  '2026-01': {
    before: decemberReplay, after: januaryReplay, changeMonths: 1, direction: 'later',
    publishedProblem: 'incompatible_model_versions',
  },
  '2026-02': { before: januaryReplay, after: february, changeMonths: 0, direction: 'unchanged' },
}

// Published examples for other submission months, keyed by submission then report.
export const otherPublishedBySubmission: ByMonth<ByMonth<Pair>> = {
  '2024-02': {
    '2025-01': {
      before: { report: '2024-12', median: '2025-01', wait: 1 },
      after: { report: '2025-01', median: '2025-03', wait: 2, low: '2025-02', high: '2025-04' },
      changeMonths: 2, direction: 'later',
    },
  },
  '2025-05': {
    '2025-10': {
      before: { report: '2025-09', median: '2025-12', wait: 3, low: '2025-11', high: '2026-01' },
      after: october, changeMonths: -1, direction: 'earlier',
    },
  },
}
