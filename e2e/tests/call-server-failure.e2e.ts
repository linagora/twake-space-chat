// The call server (POST {focus}/sfu/get) fails in four different ways, and
// an error toast over the screen before the call says which (#1245, D703,
// D757): it answered with an HTTP error (the status shown, « (error 502) »),
// it answered 200 with something the app cannot use, it could not be reached,
// or it did not answer in time. A 503 with a Retry-After is asked again once.
// The stack's server is answered here as each failure would be.
// Written for the nightly run (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn, startCall, type Fixtures } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const CORS = { 'access-control-allow-origin': '*' }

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

/**
 * A failed join is an error toast over the screen before the call, which
 * stays open so the user can try again (no alert inside it any more).
 */
const expectErrorToast = async (
  { screen }: Pick<Fixtures, 'screen'>,
  message: string | RegExp
): Promise<void> => {
  await expect(screen.getByText(message, { exact: true })).toBeVisible({
    timeout: 60_000
  })
  await expect(screen.getByTestId('pre-call-dialog')).toBeVisible()
  await expect(screen.getByTestId('call-error')).toHaveCount(0)
}

test('a call server that answers with an error says it refused the call, with the status', async ({
  app,
  browser,
  screen
}) => {
  await failToJoin({ app, browser, screen }, 'Call refused', route =>
    route.fulfill({
      status: 502,
      headers: CORS,
      contentType: 'application/json',
      body: '{"error":"boom"}'
    })
  )
  await expectErrorToast(
    { screen },
    /^The call server refused the call\b.*\(error 502\)/
  )
  await expectNoAxeViolations(browser)
})

test('a call server that answers 200 with something unreadable says so', async ({
  app,
  browser,
  screen
}) => {
  await failToJoin({ app, browser, screen }, 'Call bad answer', route =>
    route.fulfill({
      status: 200,
      headers: CORS,
      contentType: 'application/json',
      body: '{"hello":"world"}'
    })
  )
  await expectErrorToast(
    { screen },
    "The call server gave an answer the app can't use."
  )
  await expectNoAxeViolations(browser)
})

test('a call server that cannot be reached says so', async ({
  app,
  browser,
  screen
}) => {
  await failToJoin({ app, browser, screen }, 'Call unreachable', route =>
    route.abort('failed')
  )
  await expectErrorToast(
    { screen },
    "The call server can't be reached. Check your connection."
  )
  await expectNoAxeViolations(browser)
})

test('a call server that does not answer in time says so', async ({
  app,
  browser,
  screen
}) => {
  // Never answered: the app gives up after its own delay (15 s)
  await failToJoin(
    { app, browser, screen },
    'Call timeout',
    () => new Promise<void>(() => undefined)
  )
  await expectErrorToast(
    { screen },
    'The call server did not answer in time. Try again.'
  )
  await expectNoAxeViolations(browser)
})

test('a call server that asks to come back in a second is asked again, and the call starts', async ({
  app,
  browser,
  screen
}) => {
  let asked = 0
  await failToJoin({ app, browser, screen }, 'Call retried', route => {
    asked += 1
    if (asked > 1) return route.continue()
    return route.fulfill({
      status: 503,
      headers: {
        ...CORS,
        'retry-after': '1',
        'access-control-expose-headers': 'retry-after'
      },
      contentType: 'application/json',
      body: '{"error":"busy"}'
    })
  })
  await expect(screen.getByTestId('pre-call-dialog')).toHaveCount(0, {
    timeout: 60_000
  })
  await expect(screen.getByText(/The call server/)).toHaveCount(0)
  await expectNoAxeViolations(browser)
})
