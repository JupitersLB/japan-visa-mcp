// These values are invented examples for the local demonstration.
function fixture(
  submitted: string, timing: string, report: string, completionMonth: string,
  [received, completed, pending]: [number, number, number], band?: [string, string],
) {
  return {
    group: { bureau: 'Tokyo', category: 'permanent-residence', submitted, timing },
    report,
    completionMonth,
    observed: { received, completed, pending },
    method: { id: 'fixture-calendar-forecast', version: '1' },
    provenance: { kind: 'synthetic', reference: [submitted, timing, report].join('/') },
    releaseStatus: 'complete',
    ...(band && { band: { p20: band[0], p80: band[1] } }),
  }
}

const reports = [
  fixture('2025-02', 'mid', '2025-07', '2025-10', [73, 58, 438], ['2025-09', '2025-12']),
  fixture('2025-02', 'mid', '2025-08', '2025-11', [81, 57, 462], ['2025-10', '2026-01']),
  fixture('2025-02', 'mid', '2025-09', '2025-11', [77, 82, 457], ['2025-10', '2025-12']),
  fixture('2025-02', 'mid', '2025-10', '2025-10', [71, 91, 437], ['2025-10', '2025-11']),
  {
    ...fixture('2025-02', 'early', '2025-08', '2025-11', [81, 57, 462]),
    method: { id: 'fixture-calendar-forecast', version: '0' },
  },
  fixture('2025-02', 'early', '2025-09', '2025-11', [77, 82, 457]),
  fixture('2025-02', 'late', '2025-08', '2025-12', [81, 57, 462]),
  {
    ...fixture('2025-02', 'late', '2025-09', '2025-12', [77, 82, 457]),
    releaseStatus: 'stale',
  },
  {
    ...fixture('2025-03', 'mid', '2025-08', '2025-12', [81, 57, 462]),
    releaseStatus: 'partial',
  },
  fixture('2025-03', 'mid', '2025-09', '2025-12', [77, 82, 457]),
  fixture('2025-01', 'mid', '2025-09', '2025-10', [77, 82, 457]),
  fixture('2024-02', 'mid', '2024-12', '2024-12', [62, 71, 321]),
  fixture('2024-02', 'mid', '2025-01', '2025-02', [69, 74, 316], ['2025-01', '2025-03']),
]

export async function readReport(group, report: string) {
  if (group.submitted === '2025-04' && group.timing === 'mid' && report === '2025-09') {
    throw new Error('Synthetic provider failure')
  }
  const match = reports.find(snapshot =>
    snapshot.report === report && Object.keys(snapshot.group).every(key => group[key] === snapshot.group[key]),
  )
  return match ? structuredClone(match) : null
}
