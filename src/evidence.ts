import type { ApiGroup, ApiResponse, ApiSide } from './api-response.ts'
import { afterCutoff, compareInstants, directionOf, eligibleLatest, monthsBetween } from './calendar.ts'
import { limitsFor } from './fields.ts'

// All values here have passed the API schema. Check what each field means in context.
function sameGroup(actual: ApiGroup, expected: ApiGroup) {
  return actual.location === expected.location &&
    actual.application_type === expected.application_type &&
    actual.submitted_from === expected.submitted_from &&
    actual.submission_timing === expected.submission_timing
}

function validProvenance(provenance: ApiSide['provenance'], report: string, comparison: ApiResponse) {
  if (provenance.source !== comparison.resolved_basis) return false
  const { generated_at, published_at, release_revision, release_kind, release_id, supersedes } = provenance
  if (provenance.source === 'reconstructed') {
    // Both estimates use a single revision containing observations through the later cutoff.
    return afterCutoff(generated_at, comparison.current_reporting_month)
  }

  if (!afterCutoff(generated_at, report) || compareInstants(generated_at, published_at) > 0) return false
  if (release_revision === 1) return release_kind === 'monthly' && supersedes === null
  return release_kind !== 'monthly' && supersedes !== null && supersedes !== release_id
}

function validForecast(side: ApiSide, report: string, comparison: ApiResponse) {
  if (side.reporting_month !== report || side.group.submitted_from > report) return false
  if (!sameGroup(side.group, comparison.group) || !validProvenance(side.provenance, report, comparison)) {
    return false
  }

  const band = [side.p20_month, side.p50_month, side.p80_month].filter(value => value !== null)
  if (band.some((value, i) => value < side.group.submitted_from || (i > 0 && value < band[i - 1]))) return false

  if (side.status === 'unavailable') {
    return side.p50_month === null && side.remaining_months === null &&
      side.reason !== null && side.reason !== 'not_yet_submitted'
  }
  if (side.p50_month === null || side.reason !== null || side.observed === null) return false
  const wait = monthsBetween(report, side.p50_month)
  return side.remaining_months === Math.max(0, wait) && side.status === (wait <= 0 ? 'cleared' : 'projected')
}

function compatiblePair(previous: ApiSide, current: ApiSide) {
  const before = previous.provenance
  const after = current.provenance
  if (before.model_version !== after.model_version || before.model_signature !== after.model_signature) {
    return false
  }
  if (before.source === 'published') {
    return before.release_id !== after.release_id &&
      before.supersedes !== after.release_id && after.supersedes !== before.release_id
  }
  return before.dataset_revision === after.dataset_revision && before.build_id === after.build_id &&
    compareInstants(before.generated_at, after.generated_at) === 0
}

function validBasis(body) {
  const { requested_basis: requested, resolved_basis: selected, fallback_reason: reason, limitations } = body
  if (selected !== null && requested !== 'auto' && requested !== selected) return false
  const needsReason = requested === 'auto' && selected === 'reconstructed'
  if (needsReason !== (reason !== null)) return false

  const expected = limitsFor(selected)
  return limitations.length === expected.length && expected.every(value => limitations.includes(value))
}

function unavailableWithoutSides(body, input) {
  const { previous_reporting_month: prior, current_reporting_month: report, reason } = body
  const affected = body.reason_params.reporting_month
  if (body.previous !== null || body.current !== null) return false
  switch (reason) {
    case 'missing_previous_report':
      return affected === prior
    case 'missing_current_report':
      return affected === report
    case 'stale_evidence':
      return input.report === undefined && affected === report
    case 'not_yet_submitted':
      return affected === prior && body.group.submitted_from > prior
    case 'missing_published_history':
    case 'incompatible_model_versions':
      return body.requested_basis === 'published'
    case 'group_mismatch':
    case 'timing_mismatch':
    case 'incompatible_methods':
    case 'unverified_provenance':
      return true
    default:
      return false
  }
}

function validOutcome(body) {
  const { previous, current } = body
  const unavailable = [previous, current].find(side => side.status !== 'projected')
  if (body.status === 'unavailable') {
    if (!unavailable || body.reason_params.reporting_month !== unavailable.reporting_month) return false
    const reason = unavailable.status === 'cleared' ? 'already_cleared' : unavailable.reason
    return body.reason === reason
  }
  if (unavailable) return false
  const change = monthsBetween(previous.p50_month, current.p50_month)
  return body.change_months === change && body.direction === directionOf(change)
}

export function matchesRequest(body, expectedGroup, input, now) {
  const { previous_reporting_month: prior, current_reporting_month: report } = body
  if (!sameGroup(body.group, expectedGroup) || body.requested_basis !== input.basis ||
      body.timing_defaulted !== (input.timing === undefined)) return false
  if (input.report !== undefined && input.report !== report) return false
  if (monthsBetween(prior, report) !== 1 || !validBasis(body)) return false

  if (input.live && input.report === undefined) {
    const stale = body.status === 'unavailable' && body.reason === 'stale_evidence'
    const eligible = eligibleLatest(report, now)
    if (stale === eligible) return false
  }

  if (body.status === 'unavailable') {
    const affected = body.reason_params.reporting_month
    if (affected !== prior && affected !== report) return false
    if (body.resolved_basis === null) return unavailableWithoutSides(body, input)
  }

  const { previous, current } = body
  return previous !== null && current !== null &&
    validForecast(previous, prior, body) && validForecast(current, report, body) &&
    compatiblePair(previous, current) && validOutcome(body)
}
