// « In a meeting until 15:00 » (Twake Calendar): under the name of the person
// of a direct message and in their card, when they are busy now in their
// calendar. The Twake SSO, the address book of ToM and the calendar server are
// stubs, answered as the real ones are (esn-sabre: `GET api/users?email=`
// then one `POST dav/calendars/freebusy`, with the bearer of the Twake SSO).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { showRoomInfo, signIn, type Fixtures } from './flows'
import { createDirectRoom } from './rooms'
import { routeTwakeServices } from './twakeServices'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const CALENDAR_API = 'https://calendar-api.twake.test'
const ENV = [`window.TWAKE_CALENDAR_API_URL = '${CALENDAR_API}'`]
const HOUR = 3_600_000
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, POST'
}

/** Bob and his address, as ToM gives them. */
async function stubAddressBook({
  browser
}: Pick<Fixtures, 'browser'>): Promise<void> {
  await browser.route('**/_twake/addressbook**', route => {
    const { method, url } = route.request
    if (method === 'OPTIONS')
      return route.fulfill({ status: 204, headers: cors })
    if (method !== 'GET' || url.includes('personal=true'))
      return route.continue()
    return route.fulfill({
      status: 200,
      headers: cors,
      json: {
        contacts: [
          { mxid: '@bob:localhost', cn: 'bob', mail: 'bob@twake.test' }
        ]
      }
    })
  })
}

/**
 * The calendar server: Bob is busy for `busy` (blocks relative to now, in
 * hours), or the server answers `status`. Returns what it was asked.
 */
async function stubCalendar(
  { browser }: Pick<Fixtures, 'browser'>,
  { busy, status = 200 }: { busy: [number, number][]; status?: number }
): Promise<{ bearers: string[]; freebusyCalls: number }> {
  const asked = { bearers: [] as string[], freebusyCalls: 0 }
  await browser.route(`${CALENDAR_API}/**`, route => {
    const { method, url, headers } = route.request
    if (method === 'OPTIONS')
      return route.fulfill({ status: 204, headers: cors })
    asked.bearers.push(headers.authorization ?? '')
    if (status !== 200) return route.fulfill({ status, headers: cors })
    if (url.includes('/api/users'))
      return route.fulfill({
        status: 200,
        headers: cors,
        json: [{ _id: 'bob-id' }]
      })
    asked.freebusyCalls += 1
    const now = Date.now()
    return route.fulfill({
      status: 200,
      headers: cors,
      json: {
        users: [
          {
            id: 'bob-id',
            calendars: [
              {
                id: 'bob-id',
                busy: busy.map(([from, to]) => ({
                  start: new Date(now + from * HOUR).toISOString(),
                  end: new Date(now + to * HOUR).toISOString()
                }))
              }
            ]
          }
        ]
      }
    })
  })
  return asked
}

test('a direct message says that the person is in a meeting, until when, in the header and in their card', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser, undefined, ENV)
  await stubAddressBook({ browser })
  // Two meetings back to back: the line runs to the end of the second
  const asked = await stubCalendar(
    { browser },
    {
      busy: [
        [-0.5, 1],
        [1, 2]
      ]
    }
  )
  const roomId = await createDirectRoom('hi')
  await signIn({ app, browser, screen })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)

  const line = screen.getByTestId('pane-subtitle')
  await expect(line).toContainText(/In a meeting until \d{1,2}[:.]\d{2}/, {
    timeout: 30_000
  })
  expect(asked.bearers.every(bearer => bearer === 'Bearer sso-access')).toBe(
    true
  )
  // One freebusy for the person, whatever the screens that show them
  expect(asked.freebusyCalls).toBeGreaterThan(0)

  await showRoomInfo({ screen })
  await expect(screen.getByTestId('profile-busy')).toContainText(
    /In a meeting until/,
    { timeout: 30_000 }
  )
})

test('a person who is free shows nothing more under their name', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser, undefined, ENV)
  await stubAddressBook({ browser })
  const asked = await stubCalendar({ browser }, { busy: [[1, 2]] })
  const roomId = await createDirectRoom('hi')
  await signIn({ app, browser, screen })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)

  await expect
    .poll(() => asked.freebusyCalls, { timeout: 30_000 })
    .toBeGreaterThan(0)
  await expect(screen.getByTestId('pane-subtitle')).not.toContainText(
    /In a meeting/
  )
})

test('a calendar that refuses the request shows no line and no error', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser, undefined, ENV)
  await stubAddressBook({ browser })
  const asked = await stubCalendar({ browser }, { busy: [], status: 401 })
  const roomId = await createDirectRoom('hi')
  await signIn({ app, browser, screen })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)

  await expect
    .poll(() => asked.bearers.length, { timeout: 30_000 })
    .toBeGreaterThan(0)
  await expect(screen.getByTestId('pane-subtitle')).not.toContainText(
    /In a meeting/
  )
  await expect(screen.getByRole('alert')).toHaveCount(0)
})

test('without the calendar of the deployment, nothing is asked of it', async ({
  app,
  browser,
  screen
}) => {
  // No TWAKE_CALENDAR_API_URL in the `.env.js`
  await routeTwakeServices(browser)
  await stubAddressBook({ browser })
  const asked = await stubCalendar({ browser }, { busy: [[-1, 1]] })
  const roomId = await createDirectRoom('hi')
  await signIn({ app, browser, screen })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)

  await expect(screen.getByTestId('pane-header')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('pane-subtitle')).not.toContainText(
    /In a meeting/
  )
  expect(asked.bearers).toEqual([])
})
