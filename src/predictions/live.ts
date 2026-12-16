import { liveEndpoint } from './client.ts'

const deadlineMs = 15_000
const maxResponseBytes = 64 * 1024

export type Fetch = (url: URL, options: RequestInit) => Response | Promise<Response>

// This is the sole network boundary. No client-supplied hosts, headers or credentials.
export const fetchLive = async (request: Request, send: Fetch = fetch) => {
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin + url.pathname !== liveEndpoint ||
      url.username || url.password || url.hash) throw new Error('Unexpected comparison route')

  const response = await send(url, {
    method: 'GET',
    headers: { accept: 'application/json' },
    redirect: 'error',
    credentials: 'omit',
    signal: AbortSignal.timeout(deadlineMs),
  })
  if (response.status !== 200 || response.redirected || !response.body ||
      !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')) {
    await response.body?.cancel()
    throw new Error('Comparison service unavailable')
  }

  // Limit the decoded stream too, including chunked and compressed responses.
  const chunks = []
  let bytes = 0
  for await (const chunk of response.body) {
    bytes += chunk.byteLength
    if (bytes > maxResponseBytes) throw new Error('Comparison response too large')
    chunks.push(chunk)
  }
  return new Response(Buffer.concat(chunks))
}
