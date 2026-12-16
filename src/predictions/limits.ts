import type { Provider } from '../comparison/compare.ts'
import { localOutcome } from '../comparison/result.ts'

type Read = Provider['read']

const maxConcurrent = 2
const maxStarts = 12
const minuteMs = 60_000

// One budget per live provider. Use elapsed time so a wall-clock correction
// cannot reset the window. Dropped requests never wait in a queue.
export const limitLiveReads = (read: Read, elapsed = () => performance.now()): Read => {
  const starts: number[] = []
  let active = 0

  return async question => {
    if (active >= maxConcurrent) return localOutcome('busy', question)

    const now = elapsed()
    while (starts.length && starts[0] <= now - minuteMs) starts.shift()
    if (starts.length >= maxStarts) return localOutcome('rate_limited', question)

    starts.push(now)
    active++
    try {
      return await read(question)
    } finally {
      active--
    }
  }
}
