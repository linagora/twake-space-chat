// « Schedule a meeting » in the « + » of the composer (D672): the form of
// Twake Calendar for a new event, a cozy-stack intent (`CREATE
// io.cozy.calendar.events`, data `{ attendees }`) shown in a dialog of Chat,
// as the composer of Twake Mail (D65); the other members invited, and the
// room told of the meeting once created. The stack of the workplace and the
// page of Calendar that serves the intent are stubs (`routeTwakeServices`),
// which speak cozy-interapp as the real ones do (README of
// twake-calendar-frontend, « Cozy-stack intents »).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn, type Fixtures } from './flows'
import { bobReads, bobReadsLastContent, createRoom } from './rooms'
import { INTENT, routeTwakeServices } from './twakeServices'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// TWAKE_CALENDAR_URL: the `.env.js` of `routeTwakeServices` takes the place
// of the one of e2e.config.ts, so it is given again here
const CALENDAR = 'https://calendar.twake.test'
const ENV = [`window.TWAKE_CALENDAR_URL = '${CALENDAR}'`]

/**
 * The form of Calendar served for the intent: takes the attendees, shows
 * them in its heading, draws its own close (« Cancel ») and « Save », which
 * gives back `event`. Its `hideCross` hides the close button of Chat.
 */
const calendarForm = (event: Record<string, unknown>): string =>
  `<!doctype html><html lang="en"><title>Twake Calendar</title><body><main><script>
let started = false
window.addEventListener('message', event => {
  const data = event.data
  if (started || !data || data.type || !Array.isArray(data.attendees)) return
  started = true
  const main = document.querySelector('main')
  const heading = document.createElement('h1')
  heading.textContent = data.attendees.length
    ? 'New event with ' + data.attendees.join(', ')
    : 'New event'
  const save = document.createElement('button')
  save.textContent = 'Save'
  save.onclick = () => parent.postMessage({ type: '${INTENT}:done', document: ${JSON.stringify(event)} }, '*')
  const cancel = document.createElement('button')
  cancel.textContent = 'Cancel'
  cancel.onclick = () => parent.postMessage({ type: '${INTENT}:cancel' }, '*')
  main.append(heading, save, cancel)
  parent.postMessage({ type: '${INTENT}:readyToUse' }, '*')
  parent.postMessage({ type: '${INTENT}:hideCross' }, '*')
})
parent.postMessage({ type: '${INTENT}:ready' }, '*')
</script></main></body></html>`

/**
 * Calendar that cannot serve the intent (its session ended): it throws to
 * its client, as twake-calendar-frontend does once it knows it.
 */
const CALENDAR_FAILS = `<!doctype html><html lang="en"><title>Twake Calendar</title><body><main><script>
window.addEventListener('message', event => {
  const data = event.data
  if (!data || data.type || !Array.isArray(data.attendees)) return
  parent.postMessage({
    type: '${INTENT}:error',
    error: { name: 'Error', message: 'The session ended' }
  }, '*')
})
parent.postMessage({ type: '${INTENT}:ready' }, '*')
</script></main></body></html>`

// ToM is on another origin and takes a bearer: it answers the CORS preflight
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, POST, PUT, DELETE'
}

/**
 * The address book of ToM, in its own shape (`{ contacts: [{ mxid, cn, mail }] }`):
 * Bob and his address, or an error status for an outage. The ToM of the stack
 * runs without its additional features, so its own book has no address for
 * Bob (2026-11-08): the test does not depend on it.
 */
async function stubAddressBook(
  { browser }: Pick<Fixtures, 'browser'>,
  status = 200
): Promise<void> {
  await browser.route('**/_twake/addressbook**', route => {
    const { method, url } = route.request
    if (method === 'OPTIONS')
      return route.fulfill({ status: 204, headers: cors })
    // The whole book only: the own contacts and the writes go to ToM
    if (method !== 'GET' || url.includes('personal=true'))
      return route.continue()
    return route.fulfill({
      status,
      headers: cors,
      json:
        status === 200
          ? {
              contacts: [
                { mxid: '@bob:localhost', cn: 'bob', mail: 'bob@twake.test' }
              ]
            }
          : { errcode: 'M_UNKNOWN', error: 'Internal server error' }
    })
  })
}

/** Keeps where each tab goes, without leaving for a server that does not exist. */
async function stubTabs({
  browser
}: Pick<Fixtures, 'browser'>): Promise<() => Promise<string[]>> {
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
  return () =>
    browser.evaluate(
      () => (window as unknown as { calendarTabs: string[] }).calendarTabs
    )
}

/** « Schedule a meeting », from the « + » of the composer. */
async function scheduleMeeting({
  screen
}: Pick<Fixtures, 'screen'>): Promise<void> {
  await screen.getByTestId('composer-attach').click()
  const meeting = screen.getByTestId('composer-meeting')
  await expect(meeting).toContainText('Schedule a meeting')
  await expect(meeting).toContainText(
    'Calendar • Invite participants to an event'
  )
  await meeting.click()
}

/** The form of Calendar, in the dialog of Chat. */
const calendarIn = ({ browser }: Pick<Fixtures, 'browser'>) =>
  browser.frameLocator('[data-testid="meeting-picker"] iframe')

test('a user schedules a meeting from the composer, in the form of Twake Calendar, the room told of it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const title = `Review ${stamp}`
  const services = await routeTwakeServices(
    browser,
    calendarForm({
      uid: `uid-${stamp}`,
      title,
      start: '2026-11-12T09:00:00Z',
      end: '2026-11-12T10:00:00Z',
      allDay: false,
      timeZone: 'Europe/Paris',
      videoConferenceUrl: `https://meet.twake.test/${stamp}`,
      url: `${CALENDAR}/events/uid-${stamp}`,
      // Every attendee, the organizer too (meeting card v2, 2026-11-20)
      attendees: [
        { email: 'alice@twake.test', name: 'Alice' },
        { email: 'bob@twake.test', name: null }
      ]
    }),
    ENV
  )
  const roomId = await createRoom(`Meeting ${stamp}`, 'Shall we meet?')
  await stubAddressBook({ browser })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Meeting ${stamp}`)

  await scheduleMeeting({ screen })

  // The stack sends the intent to Calendar, Bob invited by his address
  const calendar = calendarIn({ browser })
  await expect(
    calendar.getByRole('heading', { name: 'New event with bob@twake.test' })
  ).toBeVisible({ timeout: 30_000 })
  expect(JSON.parse(services.intent)).toMatchObject({
    data: {
      attributes: { action: 'CREATE', type: 'io.cozy.calendar.events' }
    }
  })
  // Calendar shows its form: Escape does not drop what is being written,
  // and its own close takes the place of the one of Chat
  const dialog = screen.getByRole('dialog', { name: 'Schedule a meeting' })
  await browser.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  await expect(screen.getByTestId('meeting-close')).toHaveCount(0)

  await calendar.getByRole('button', { name: 'Save' }).click()

  // Created in Calendar: the dialog closes, the room reads the meeting
  await expect(dialog).toHaveCount(0, { timeout: 15_000 })
  await expect(screen.getByTestId('timeline')).toContainText(title, {
    timeout: 15_000
  })
  // Its card names who Calendar invited; the organizer, who sent it, is
  // offered no answer (meeting card v2, 2026-11-20)
  const card = screen.getByTestId('meeting-card').filter({ hasText: title })
  await expect(card.getByText('2 participants', { exact: true })).toBeVisible()
  // Alice, whom the address book does not list, by the initials of her name
  await expect(card.getByText('AL', { exact: true })).toBeVisible()
  await expect(card.getByRole('button', { name: 'Yes' })).toHaveCount(0)
  await expect(card.getByRole('button', { name: 'No' })).toHaveCount(0)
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
  // Once on the server (the card shows from the local echo before): the
  // room reads its attendees by their Matrix id, found in the address book
  // by their address, never that address (orchestrator, 2026-11-20)
  const key = (await bobReadsLastContent(roomId))['app.twake.chat.meeting']
  expect(key).toMatchObject({
    uid: `uid-${stamp}`,
    attendees: [
      { user_id: null, name: 'Alice' },
      { user_id: '@bob:localhost', name: null }
    ]
  })
  expect(JSON.stringify(key)).not.toContain('@twake.test')
})

// Calendar takes its time: it takes the attendees, then waits for a button
// to say it is ready (`readyToUse`), so that the check is deterministic,
// never a sleep
const CALENDAR_WAITING = `<!doctype html><html lang="en"><title>Twake Calendar</title><body><main><script>
let started = false
window.addEventListener('message', event => {
  const data = event.data
  if (started || !data || data.type || !Array.isArray(data.attendees)) return
  started = true
  const ready = document.createElement('button')
  ready.textContent = 'Ready to use'
  ready.onclick = () => parent.postMessage({ type: '${INTENT}:readyToUse' }, '*')
  document.querySelector('main').append(ready)
})
parent.postMessage({ type: '${INTENT}:ready' }, '*')
</script></main></body></html>`

test('the skeleton of Calendar shows until Calendar is ready, with the only close button of Chat', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser, CALENDAR_WAITING, ENV)
  const stamp = String(Date.now())
  await createRoom(`Meeting skeleton ${stamp}`, 'Shall we meet?')
  await stubAddressBook({ browser })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Meeting skeleton ${stamp}`)

  await scheduleMeeting({ screen })

  const skeleton = screen.getByTestId('meeting-skeleton')
  const calendar = calendarIn({ browser })
  await expect(
    calendar.getByRole('button', { name: 'Ready to use' })
  ).toBeAttached({ timeout: 30_000 })
  await expect(skeleton).toBeVisible()
  // A skeleton on everything: grey shapes, none of the words of the form
  await expect(skeleton).toHaveText('')
  await expect(screen.getByTestId('meeting-picker')).toHaveAttribute(
    'aria-busy',
    'true'
  )
  await expect(
    screen
      .getByRole('dialog', { name: 'Schedule a meeting' })
      .getByRole('button', { name: 'Close' })
  ).toHaveCount(1)

  // The skeleton covers the frame: Enter reaches its button
  await calendar.getByRole('button', { name: 'Ready to use' }).press('Enter')

  await expect(skeleton).toHaveCount(0)
  await expect(screen.getByTestId('meeting-picker')).not.toHaveAttribute(
    'aria-busy',
    'true'
  )
})

// D868 (Clément, 2026-12-02): the box of Chat starts at the size of the form
// of Calendar, 570 px wide, the width Calendar asks for. The single dialog
// needs linagora/twake-calendar-frontend#2218 (below 600 px Calendar keeps
// 32 px around its own dialog).
test('the dialog of Twake Calendar is 570 px wide on a desktop screen', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await routeTwakeServices(
    browser,
    calendarForm({ title: `Width ${stamp}` }),
    ENV
  )
  await createRoom(`Meeting width ${stamp}`, 'Shall we meet?')
  await stubAddressBook({ browser })
  await browser.setViewport({ width: 1280, height: 900 })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Meeting width ${stamp}`)

  await scheduleMeeting({ screen })

  await expect(
    calendarIn({ browser }).getByRole('heading', { name: /^New event/ })
  ).toBeVisible({ timeout: 30_000 })
  const box = await screen.getByTestId('meeting-picker').boundingBox()
  expect(Math.round(box?.width ?? 0)).toBe(570)
})

test('a user who closes the form of Twake Calendar without saving sends nothing to the room', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const title = `Never ${stamp}`
  await routeTwakeServices(
    browser,
    calendarForm({
      uid: `uid-${stamp}`,
      title,
      start: '2026-11-12T09:00:00Z',
      end: '2026-11-12T10:00:00Z',
      allDay: false,
      timeZone: 'Europe/Paris',
      videoConferenceUrl: null,
      url: null
    }),
    ENV
  )
  const roomId = await createRoom(`Meeting cancel ${stamp}`, 'Shall we meet?')
  await stubAddressBook({ browser })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Meeting cancel ${stamp}`)
  const tabs = await stubTabs({ browser })

  await scheduleMeeting({ screen })
  const calendar = calendarIn({ browser })
  await calendar
    .getByRole('button', { name: 'Cancel' })
    .click({ timeout: 30_000 })

  await expect(
    screen.getByRole('dialog', { name: 'Schedule a meeting' })
  ).toHaveCount(0, { timeout: 15_000 })
  // Nothing in the room, no tab of Calendar either
  expect((await bobReads(roomId)).some(text => text.includes(title))).toBe(
    false
  )
  expect(await tabs()).toEqual([])
})

test('a user whose Twake Calendar cannot show its form in Chat gets it in a tab', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await routeTwakeServices(browser, CALENDAR_FAILS, ENV)
  await createRoom(`Meeting tab ${stamp}`, 'Shall we meet?')
  await stubAddressBook({ browser })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Meeting tab ${stamp}`)
  const tabs = await stubTabs({ browser })

  await scheduleMeeting({ screen })

  await expect(
    screen.getByRole('dialog', { name: 'Schedule a meeting' })
  ).toHaveCount(0, { timeout: 30_000 })
  await expect
    .poll(tabs, { timeout: 15_000 })
    .toEqual([`${CALENDAR}/newEvent?attendee=bob%40twake.test`])
})

// ToM down at the opening (Clément, 2026-11-08): the form all the same,
// nobody added, and a toast that says so
test('a user whose address book cannot be read gets the form, told the attendees were not added', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await routeTwakeServices(
    browser,
    calendarForm({ title: `Outage ${stamp}` }),
    ENV
  )
  await createRoom(`Meeting outage ${stamp}`, 'Shall we meet?')
  await stubAddressBook({ browser }, 500)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Meeting outage ${stamp}`)

  await scheduleMeeting({ screen })

  // Calendar got no attendee; its form stays open beside the toast
  await expect(
    calendarIn({ browser }).getByRole('heading', {
      name: 'New event',
      exact: true
    })
  ).toBeVisible({ timeout: 30_000 })
  await expect(
    screen
      .getByRole('alert')
      .filter({ hasText: 'Attendees could not be added' })
  ).toBeVisible({ timeout: 15_000 })
})
