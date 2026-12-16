import { z } from 'zod'
import {
  basis, count, direction, evidenceProblem, fallbackReason, forecastStatus, modelVersion,
  limitations, month, observationScope, reasonCodes, releaseKind, resolvedBasis, timing,
} from '../comparison/fields.ts'

// The upstream JSON contract uses snake_case. Only validated values leave the adapter.
const timestamp = z.iso.datetime({ offset: true }).refine(value =>
  !value.startsWith('0000') && !/\.\d{7}/.test(value) && Number.isFinite(Date.parse(value)),
)
const digest = z.string().length(64).regex(/^[0-9a-f]+$/)
const group = z.strictObject({
  location: z.string().min(1),
  application_type: z.string().min(1),
  submitted_from: month,
  submission_timing: timing,
})

const generation = {
  dataset_revision: digest,
  method: z.literal('M7_hybrid_ewma_elastic'),
  metric: z.literal('p50_month'),
  model_version: modelVersion,
  model_signature: digest,
  build_id: digest,
  generated_at: timestamp,
}

const provenance = z.discriminatedUnion('source', [
  z.strictObject({
    ...generation,
    source: z.literal('published'),
    published_at: timestamp,
    release_id: digest,
    release_revision: z.int().positive(),
    release_kind: releaseKind,
    supersedes: digest.nullable(),
  }),
  z.strictObject({
    ...generation,
    source: z.literal('reconstructed'),
    published_at: z.null(),
    release_id: z.null(),
    release_revision: z.null(),
    release_kind: z.null(),
    supersedes: z.null(),
  }),
])

const side = z.strictObject({
  group,
  reporting_month: month,
  status: forecastStatus,
  p20_month: month.nullable(),
  p50_month: month.nullable(),
  p80_month: month.nullable(),
  reason: evidenceProblem.nullable(),
  remaining_months: count.nullable(),
  observed: z.strictObject({
    scope: observationScope,
    received: count,
    processed: count,
    pending: count,
  }).nullable(),
  provenance,
})

const common = {
  group,
  timing_defaulted: z.boolean(),
  requested_basis: basis,
  previous_reporting_month: month,
  current_reporting_month: month,
  fallback_reason: fallbackReason.nullable(),
  limitations,
}

export const apiResponse = z.discriminatedUnion('status', [
  z.strictObject({
    ...common,
    status: z.literal('compared'),
    resolved_basis: resolvedBasis,
    previous: side,
    current: side,
    change_months: z.int(),
    direction,
  }),
  z.strictObject({
    ...common,
    status: z.literal('unavailable'),
    resolved_basis: resolvedBasis.nullable(),
    reason: z.enum(reasonCodes),
    reason_params: z.strictObject({ reporting_month: month }),
    previous: side.nullable(),
    current: side.nullable(),
  }),
])

export type ApiResponse = z.infer<typeof apiResponse>
export type ApiSide = z.infer<typeof side>
export type ApiGroup = z.infer<typeof group>
