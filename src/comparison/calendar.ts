// Calendar arithmetic compares whole YYYY-MM values, independent of the host time zone.
const japanOffsetMs = 9 * 60 * 60 * 1000
const maxReportLag = 3

const monthIndex = (value: string) => {
  const [year, number] = value.split('-').map(Number)
  return year * 12 + number
}

export const previousMonth = (value: string) => {
  const [year, month] = value.split('-').map(Number)
  return String(month === 1 ? year - 1 : year).padStart(4, '0') + '-' +
    String(month === 1 ? 12 : month - 1).padStart(2, '0')
}

export const monthsBetween = (from: string, to: string) => monthIndex(to) - monthIndex(from)

export const directionOf = (change: number) => {
  if (change === 0) return 'unchanged'
  return change < 0 ? 'earlier' : 'later'
}

export const eligibleLatest = (report: string, now: number) => {
  const japanMonth = new Date(now + japanOffsetMs).toISOString().slice(0, 7)
  const lag = monthsBetween(report, japanMonth)
  return lag >= 0 && lag <= maxReportLag
}

export const afterCutoff = (timestamp: string, report: string) => {
  // A full reporting month closes at midnight on the first day of the next month in Japan.
  const first = new Date(report + '-01T00:00:00Z')
  const next = first.setUTCMonth(first.getUTCMonth() + 1)
  return Date.parse(timestamp) >= next - japanOffsetMs
}

const subMillisecond = (timestamp: string) => {
  // Date.parse retains milliseconds. The validated API timestamp can carry three more digits.
  const digits = /\.(\d+)/.exec(timestamp)?.[1] ?? ''
  return Number(digits.padEnd(6, '0').slice(3))
}

export const compareInstants = (left: string, right: string) => {
  return Date.parse(left) - Date.parse(right) || subMillisecond(left) - subMillisecond(right)
}
