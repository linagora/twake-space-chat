// « Schedule a meeting » in the « + » of the composer (Dxxx): the form of
// Twake Calendar framed in a dialog of Chat, the other members invited, and
// the room told of the meeting once created. Calendar is a stub page that
// speaks the contract (`twake-calendar:*`): ready, then, once greeted by its
// parent, what the test asks.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReads, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// TWAKE_CALENDAR_URL of e2e.config.ts
const CALENDAR = 'https://calendar.twake.test'

type Fixtures = Parameters<Parameters<typeof test>[1]>[0]

/**
 * The embedded form of Calendar: says it is ready, and once its parent greets
 * it, answers `reply` to the origin of that greeting. Keeps the address it was
 * opened at.
 */
async function stubCalendar(
  { browser }: Fixtures,
  reply: Record<string, unknown>
): Promise<{ openedAt: () => string }> {
  let openedAt = ''
  await browser.route(`${CALENDAR}/embed/newEvent**`, route => {
    openedAt = route.request.url
    return route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: `<!doctype html><html lang="en"><head><title>New event</title></head>
<body><main><h1>New event</h1></main><script>
// Greeted on load and on ready: one answer, as Calendar sends one event
let hasReplied = false
addEventListener('message', event => {
  if (event.source !== window.parent) return
  if (event.data?.type !== 'twake-calendar:hello' || hasReplied) return
  hasReplied = true
  window.parent.postMessage(${JSON.stringify(reply)}, event.origin)
})
window.parent.postMessage({ type: 'twake-calendar:ready' }, '*')
</script></body></html>`
    })
  })
  return { openedAt: () => openedAt }
}

/** « Schedule a meeting », from the « + » of the composer. */
async function scheduleMeeting({ screen }: Fixtures): Promise<void> {
  await screen.getByTestId('composer-attach').click()
  await screen.getByRole('menuitem', { name: 'Schedule a meeting' }).click()
}

test('a user schedules a meeting from the composer, the room told of it', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const title = `Review ${stamp}`
  const roomId = await createRoom(`Meeting ${stamp}`, 'Shall we meet?')
  const calendar = await stubCalendar(fixtures, {
    type: 'twake-calendar:event-created',
    event: {
      uid: `uid-${stamp}`,
      title,
      start: '2026-11-12T09:00:00Z',
      end: '2026-11-12T10:00:00Z',
      allDay: false,
      timeZone: 'Europe/Paris',
      videoConferenceUrl: `https://meet.twake.test/${stamp}`,
      url: `${CALENDAR}/event/${stamp}`
    }
  })
  await signIn(fixtures)
  await openRoom(fixtures, `Meeting ${stamp}`)

  await scheduleMeeting(fixtures)

  // Bob, the other member, invited by his address
  await expect
    .poll(() => calendar.openedAt(), { timeout: 15_000 })
    .toBe(`${CALENDAR}/embed/newEvent?attendee=bob%40twake.test`)
  // Created in Calendar: the dialog closes, the room reads the meeting
  await expect(
    screen.getByRole('dialog', { name: 'Schedule a meeting' })
  ).toHaveCount(0, { timeout: 15_000 })
  await expect(screen.getByTestId('timeline')).toContainText(title, {
    timeout: 15_000
  })
  // One message, with the link of the video conference
  await expect
    .poll(
      async () => (await bobReads(roomId)).filter(text => text.includes(title)),
      { timeout: 15_000 }
    )
    .toHaveLength(1)
  expect((await bobReads(roomId)).find(text => text.includes(title))).toContain(
    `https://meet.twake.test/${stamp}`
  )
})

test('a user asked to sign in to Calendar gets its form in a tab', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Meeting tab ${stamp}`, 'Shall we meet?')
  await stubCalendar(fixtures, { type: 'twake-calendar:login-required' })
  await signIn(fixtures)
  await openRoom(fixtures, `Meeting tab ${stamp}`)
  // Keeps where the tab goes, without leaving for a server that does not exist
  await browser.evaluate(() => {
    const opened: string[] = []
    const tab = {
      opener: window,
      location: {
        set href(url: string) {
          opened.push(url)
        },
        get href() {
          return opened.at(-1) ?? ''
        }
      }
    }
    Object.assign(window, {
      calendarTabs: opened,
      open: (url?: string) => {
        if (url) opened.push(url)
        return tab
      }
    })
  })

  await scheduleMeeting(fixtures)

  await expect(
    screen.getByRole('dialog', { name: 'Schedule a meeting' })
  ).toHaveCount(0, { timeout: 15_000 })
  await expect
    .poll(() =>
      browser.evaluate(
        () => (window as unknown as { calendarTabs: string[] }).calendarTabs
      )
    )
    .toEqual([`${CALENDAR}/newEvent?attendee=bob%40twake.test`])
})
