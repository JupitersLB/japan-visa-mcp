import { z } from 'zod'
import { basis, defaultBasis, defaultTiming, month, timing } from './fields.ts'

export const bureaus = [
  'Chubu Airport', 'Fukuoka', 'Haneda Airport', 'Hiroshima', 'Kansai Airport', 'Kobe',
  'Nagoya', 'Naha', 'Narita Airport', 'Osaka', 'Sapporo', 'Sendai', 'Takamatsu',
  'Tokyo', 'Total', 'Yokohama',
] as const
export const categories = [
  'activities-outside-scope', 'extension', 'permanent-residence', 're-entry',
  'residence-status-acquisition', 'status-change',
] as const
export const groupSchema = z.strictObject({
  bureau: z.enum(bureaus),
  category: z.enum(categories),
  submitted: month,
  timing,
})

export const inputSchema = z.strictObject({
  bureau: z.string().max(32),
  category: z.string().max(32),
  submitted: z.string().max(16).optional(),
  timing: z.string().max(8).optional(),
  report: z.string().max(7).optional(),
  basis: basis.optional(),
}, { error: 'Use only the documented comparison fields.' })

export interface Question {
  group: z.infer<typeof groupSchema>
  timingDefaulted: boolean
  requestedBasis: z.infer<typeof basis>
  report?: string
}

type InputError = { error: 'unsupported_input' | 'submission_required' }

const monthNames = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
]
const monthOnly = new Set([...monthNames, ...monthNames.map(name => name.slice(0, 3)), 'sept'])

const needsYear = (submitted?: string) => {
  const value = submitted?.trim().toLowerCase()
  return !value || /^[0-9]{1,2}$/.test(value) || monthOnly.has(value.replace(/\.$/, ''))
}

export const serviceCode = (label: string) => label.toLowerCase().replace(/[ -]/g, '_')

const canonicalLabel = (labels: readonly string[], input: string) => {
  const requested = serviceCode(input)
  return labels.find(label => serviceCode(label) === requested)
}

const validReport = (report: string | undefined, submitted: string) => {
  if (report === undefined) return true
  // The comparison needs a preceding month in the supported calendar.
  return month.safeParse(report).success && report !== '0001-01' && report >= submitted
}

export const parseQuestion = (input: unknown, { live }: { live: boolean }): Question | InputError => {
  const parsed = inputSchema.safeParse(input)
  if (!parsed.success) return { error: 'unsupported_input' }
  const { bureau, category, submitted, timing, report, basis = defaultBasis } = parsed.data
  if (needsYear(submitted)) return { error: 'submission_required' }

  // Select known labels before any request. Never send the caller's free text.
  const selected = groupSchema.safeParse({
    bureau: canonicalLabel(bureaus, bureau),
    category: canonicalLabel(categories, category),
    submitted,
    timing: timing ?? defaultTiming,
  })
  if (!selected.success || !validReport(report, selected.data.submitted)) return { error: 'unsupported_input' }
  const group = selected.data
  if (!live && (group.bureau !== 'Tokyo' || group.category !== 'permanent-residence')) {
    return { error: 'unsupported_input' }
  }
  return { group, timingDefaulted: timing === undefined, requestedBasis: basis, report }
}
