// The call server (POST {focus}/sfu/get) fails in three different ways, and
// the dialog before the call says which (#1245, D703): it answered with an
// HTTP error, it answered 200 with something unreadable, or it could not be
// reached. The stack's server is answered here as each failure would be.
// Written for the nightly run (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn, startCall } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const CORS = { 'access-control-allow-origin': '*' }

type Fixtures = Parameters<Parameters<typeof test>[1]>[0]

/** Opens the screen before the call of a new room, with /sfu/get answered by `answer`. */
async function failToJoin(
  fixtures: Fixtures,
  label: string,
  answer: (
    route: Parameters<Parameters<Fixtures['browser']['route']>[1]>[0]
  ) => unknown
): Promise<void> {
  const { screen, browser } = fixtures
  const name = `${label} ${String(Date.now())}`
  await createRoom(name, 'Hello')
  // The page runs the client, as without a shared worker: the routes of the
  // page do not see the requests of a shared worker
  await browser.addInitScript(() => {
    Reflect.deleteProperty(window, 'SharedWorker')
  })
  await browser.route('**/sfu/get', route => {
    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: {
          ...CORS,
          'access-control-allow-headers': '*',
          'access-control-allow-methods': 'POST'
        }
      })
    }
    return answer(route)
  })
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await startCall(fixtures)
  await screen.getByTestId('join-call').click()
}

test('a call server that answers with an error says it refused the call', async fixtures => {
  await failToJoin(fixtures, 'Call refused', route =>
    route.fulfill({
      status: 500,
      headers: CORS,
      contentType: 'application/json',
      body: '{"error":"boom"}'
    })
  )
  await expect(fixtures.screen.getByTestId('call-error')).toHaveText(
    'The call server refused the call (error from the server).',
    { timeout: 60_000 }
  )
  await expectNoAxeViolations(fixtures.browser)
})

test('a call server that answers 200 with something unreadable says so', async fixtures => {
  await failToJoin(fixtures, 'Call bad answer', route =>
    route.fulfill({
      status: 200,
      headers: CORS,
      contentType: 'application/json',
      body: '{"hello":"world"}'
    })
  )
  await expect(fixtures.screen.getByTestId('call-error')).toHaveText(
    'The call server sent an answer that could not be read.',
    { timeout: 60_000 }
  )
  await expectNoAxeViolations(fixtures.browser)
})

test('a call server that cannot be reached says so', async fixtures => {
  await failToJoin(fixtures, 'Call unreachable', route => route.abort('failed'))
  await expect(fixtures.screen.getByTestId('call-error')).toHaveText(
    'The call server could not be reached.',
    { timeout: 60_000 }
  )
  await expectNoAxeViolations(fixtures.browser)
})
