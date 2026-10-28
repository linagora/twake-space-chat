import { type test } from '@e2e-dev/web'

type Fixtures = Parameters<Parameters<typeof test>[1]>[0]

// The base URL of the side service in the well-known of the stack
// (side_service, D405; docker/synapse/homeserver.yaml)
export const SIDE_SERVICE = 'http://127.0.0.1:3003'

export const SIDE_SERVICE_CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers':
    'authorization, content-type, x-matrix-server-name',
  'access-control-allow-methods': 'GET, PUT, POST',
  'access-control-expose-headers': 'retry-after'
}

/** A route of the assistant of the user who signed in, at the side service. */
export function myAssistant(suffix = ''): string {
  return `${SIDE_SERVICE}/assistants/me${suffix}`
}

/** The harness records the home room of the assistant. */
export async function acceptHomeRoom({
  browser
}: Pick<Fixtures, 'browser'>): Promise<void> {
  await browser.route(myAssistant('/home'), route =>
    route.fulfill({ status: 204, headers: SIDE_SERVICE_CORS })
  )
}

/** The harness gives this bot as the assistant, whatever is asked. */
export async function answerAsAssistant(
  { browser }: Pick<Fixtures, 'browser'>,
  bot: { userId: string; deviceId: string; masterKey: string }
): Promise<void> {
  await acceptHomeRoom({ browser })
  await browser.route(myAssistant(), route =>
    route.fulfill({ status: 200, headers: SIDE_SERVICE_CORS, json: bot })
  )
}
