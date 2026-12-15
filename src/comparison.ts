import { z } from 'zod'

const source = 'Synthetic fixtures for Japan Visa Predictions'
const calendarMonth = /^(?!0000)[0-9]{4}-(?:0[1-9]|1[0-2])$/
const monthSchema = z.string().length(7).regex(calendarMonth)
const groupSchema = z.strictObject({
  bureau: z.literal('Tokyo'),
  category: z.literal('permanent-residence'),
  submitted: monthSchema,
  timing: z.enum(['early', 'mid', 'late']),
})

export const inputSchema = z.strictObject({
  bureau: z.string(),
  category: z.string(),
  submitted: z.string().optional(),
  timing: z.string(),
  report: z.string(),
})

const label = z.string().trim().min(1)
const count = z.int().nonnegative()
const snapshotSchema = z.strictObject({
  group: groupSchema,
  report: monthSchema,
  completionMonth: monthSchema,
  observed: z.strictObject({ received: count, completed: count, pending: count }),
  method: z.strictObject({ id: label, version: label }),
  provenance: z.strictObject({ kind: z.literal('synthetic'), reference: label }),
  releaseStatus: z.enum(['complete', 'stale', 'partial']),
  band: z.strictObject({ p20: monthSchema, p80: monthSchema }).optional(),
}).refine(({ group, report, completionMonth, band }) =>
  group.submitted <= report && report <= completionMonth &&
  (!band || (group.submitted <= band.p20 && band.p20 <= completionMonth &&
    completionMonth <= band.p80)),
)

const lookupReasons = [
  'missing_report', 'stale_report', 'partial_release', 'provider_error',
  'wrong_group', 'wrong_cutoff', 'invalid_snapshot',
]

const lookupFailureSchema = z.strictObject({
  status: z.literal('unavailable'),
  reason: z.enum(lookupReasons),
  message: z.string(),
})

export const lookupResultSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('found'), snapshot: snapshotSchema }),
  lookupFailureSchema,
])

const reportingMonths = { previousReport: monthSchema, currentReport: monthSchema }
export const outputSchema = z.strictObject({
  source: z.literal(source),
  outcome: z.discriminatedUnion('status', [
    z.strictObject({
      status: z.literal('compared'),
      group: groupSchema,
      ...reportingMonths,
      previous: snapshotSchema,
      current: snapshotSchema,
      changeMonths: z.int(),
      previousRemainingMonths: count,
      currentRemainingMonths: count,
      message: z.string(),
    }),
    z.strictObject({
      status: z.literal('unavailable'),
      group: groupSchema.optional(),
      previousReport: monthSchema.optional(),
      currentReport: monthSchema.optional(),
      reason: z.enum([
        ...lookupReasons.filter(reason => reason !== 'missing_report'),
        'unsupported_input', 'missing_previous', 'missing_current', 'incompatible_method',
      ]),
      message: z.string(),
    }),
    z.strictObject({
      status: z.literal('clarification'),
      reason: z.literal('submission_required'),
      message: z.string(),
    }),
  ]),
})

function monthIndex(month: string) {
  const [year, number] = month.split('-').map(Number)
  return year * 12 + number - 1
}

function previousMonth(current: string) {
  const index = monthIndex(current) - 1
  const year = String(Math.floor(index / 12)).padStart(4, '0')
  const month = String(index % 12 + 1).padStart(2, '0')
  return year + '-' + month
}

function result(outcome) {
  return outputSchema.parse({ source, outcome })
}

function unavailable(reason, message, prepared = {}) {
  return result({ ...prepared, status: 'unavailable', reason, message })
}

export function prepareComparison(input: unknown) {
  const parsed = inputSchema.safeParse(input)
  if (!parsed.success) {
    return unavailable('unsupported_input', 'Provide bureau, category, timing and reporting month.')
  }
  const { report, ...requestedGroup } = parsed.data
  const submission = requestedGroup.submitted?.trim()
  const monthName = /^(january|february|march|april|may|june|july|august|september|october|november|december)$/i
  if (!submission || /^[0-9]{1,2}$/.test(submission) || monthName.test(submission)) {
    return result({
      status: 'clarification',
      reason: 'submission_required',
      message: 'What year and month did the group submit its application? Use YYYY-MM.',
    })
  }

  const group = groupSchema.safeParse(requestedGroup)
  if (!group.success || !monthSchema.safeParse(report).success || report === '0001-01' ||
      (group.success && report < group.data.submitted)) {
    return unavailable(
      'unsupported_input',
      'The fixtures cover Tokyo permanent residence with early, mid or late submission timing. ' +
      'Use valid YYYY-MM dates and a report at or after submission.',
    )
  }

  return { group: group.data, currentReport: report, previousReport: previousMonth(report) }
}

function lookupFailure(reason: string, message: string) {
  return { status: 'unavailable', reason, message }
}

function checkSnapshot(snapshot: z.infer<typeof snapshotSchema>, group: z.infer<typeof groupSchema>, report: string) {
  if (Object.keys(group).some(key => snapshot.group[key] !== group[key])) {
    return lookupFailure('wrong_group', 'The report describes a different applicant group or submission timing.')
  }
  if (snapshot.report !== report) {
    return lookupFailure('wrong_cutoff', 'The report cutoff does not match the requested month.')
  }
  if (snapshot.releaseStatus === 'stale') {
    return lookupFailure('stale_report', 'The report is marked stale.')
  }
  if (snapshot.releaseStatus === 'partial') {
    return lookupFailure('partial_release', 'The report release is incomplete.')
  }
  return { status: 'found', snapshot }
}

export async function lookupReport(group: z.infer<typeof groupSchema>, report: string, readReport) {
  let raw
  try {
    raw = await readReport(group, report)
  } catch {
    return lookupFailure('provider_error', 'The report provider failed.')
  }
  if (raw === null) {
    return lookupFailure('missing_report', 'The report is unavailable.')
  }
  const parsed = snapshotSchema.safeParse(raw)
  if (!parsed.success) {
    return lookupFailure('invalid_snapshot', 'The forecast snapshot failed validation.')
  }
  return checkSnapshot(parsed.data, group, report)
}

function checkedLookup(raw, group, report) {
  const parsed = lookupResultSchema.safeParse(raw)
  if (!parsed.success) {
    return lookupFailure('invalid_snapshot', 'The forecast snapshot failed validation.')
  }
  const lookup = parsed.data
  if (lookup.status === 'found') {
    return checkSnapshot(lookup.snapshot, group, report)
  }
  return lookup
}

export function compareReports(prepared, previousLookup, currentLookup) {
  const { group, previousReport, currentReport } = prepared
  const currentResult = checkedLookup(currentLookup, group, currentReport)
  const previousResult = checkedLookup(previousLookup, group, previousReport)
  for (const [role, report, lookup] of [
    ['current', currentReport, currentResult],
    ['previous', previousReport, previousResult],
  ]) {
    if (lookup.status === 'unavailable') {
      const reason = lookup.reason === 'missing_report' ? 'missing_' + role : lookup.reason
      return unavailable(reason, 'For the ' + report + ' cutoff: ' + lookup.message, prepared)
    }
  }

  const previous = previousResult.snapshot
  const current = currentResult.snapshot
  if (previous.method.id !== current.method.id || previous.method.version !== current.method.version) {
    return unavailable('incompatible_method', 'The two reports use different estimation methods or versions.', prepared)
  }

  const changeMonths = monthIndex(current.completionMonth) - monthIndex(previous.completionMonth)
  const movement = changeMonths === 0
    ? 'The estimated completion month stayed at ' + current.completionMonth + '.'
    : 'The estimated completion month moved from ' + previous.completionMonth + ' to ' + current.completionMonth + '.'
  return result({
    ...prepared,
    status: 'compared',
    previous,
    current,
    changeMonths,
    previousRemainingMonths: monthIndex(previous.completionMonth) - monthIndex(previousReport),
    currentRemainingMonths: monthIndex(current.completionMonth) - monthIndex(currentReport),
    message: movement,
  })
}

export async function compare(input: unknown, readReport) {
  const prepared = prepareComparison(input)
  if ('outcome' in prepared) return prepared
  const { group, previousReport, currentReport } = prepared
  const [previous, current] = await Promise.all([
    lookupReport(group, previousReport, readReport),
    lookupReport(group, currentReport, readReport),
  ])
  return compareReports(prepared, previous, current)
}
