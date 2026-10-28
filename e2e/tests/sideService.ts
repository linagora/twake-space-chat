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

export interface MyBot {
  userId: string
  deviceId: string
  masterKey: string
}

/**
 * Asks the side service for the assistant of a user, as the app does: an
 * OpenID token of the homeserver, then `PUT /assistants/me` (creates it if
 * needed). The status says why there is no bot: 404 `no assistant`, 503 while
 * the harness is not ready, 409 `recovery_needed`.
 */
export async function askMyAssistant(
  homeserver: string,
  userId: string,
  accessToken: string
): Promise<{ status: number; bot: MyBot | null }> {
  const tokenResponse = await fetch(
    `${homeserver}/_matrix/client/v3/user/${encodeURIComponent(userId)}/openid/request_token`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json'
      },
      body: '{}'
    }
  )
  const openId = (await tokenResponse.json()) as {
    access_token: string
    matrix_server_name: string
  }
  const response = await fetch(myAssistant(), {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${openId.access_token}`,
      'content-type': 'application/json',
      'x-matrix-server-name': openId.matrix_server_name
    },
    body: JSON.stringify({ timezone: 'UTC' })
  })
  return {
    status: response.status,
    bot: response.ok ? ((await response.json()) as MyBot) : null
  }
}
