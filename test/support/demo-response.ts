import { syntheticResponse } from '../../src/demo/transport.ts'
import { fixtureEndpoint } from '../../src/predictions/client.ts'

// Replay the live query against invented reports without making a network request.
export const demoResponse = (url: URL) => syntheticResponse(new Request(fixtureEndpoint + url.search))
