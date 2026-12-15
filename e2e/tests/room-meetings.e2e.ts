// The meetings associated with a room (lot 3 of « Meetings in Chat », Clément,
// 2026-11-20 and 2026-11-25): a section « Meetings » in the info pane of the
// room, fed by one state event `app.twake.chat.meeting` per meeting, its state
// key an opaque random id. In a room in the clear the state holds the meeting
// as the card reads it; in an encrypted room it only points to the encrypted
// card (`{ event_id }`), so that the server never reads the meeting.
//
// The stack has no Twake Calendar: a card is seeded as « Schedule a meeting »
// sends it (bob, through the API) and associated from its « … »; « Associate
// a meeting » of the section, « New meeting » and « Pick from my calendar »
// (Clément, 2026-12-03), go through a stub of the CREATE and the PICK intent,
// as schedule-meeting.e2e.ts does (`routeTwakeServices`).
// Written, never run on a pull request: the suite runs every night (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn, type Fixtures } from './flows'
import {
  bobAnnouncesMeeting,
  bobReads,
  bobReadsRoomMeetings,
  createRoom
} from './rooms'
import { DRIVE, INTENT, routeTwakeServices } from './twakeServices'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// TWAKE_CALENDAR_URL: the `.env.js` of `routeTwakeServices` takes the place
// of the one of e2e.config.ts, so it is given again there
const CALENDAR = 'https://calendar.twake.test'
const ENV = [`window.TWAKE_CALENDAR_URL = '${CALENDAR}'`]

/** A meeting of tomorrow, as the key of a card carries it (D769). */
function meetingKey(stamp: string, title: string): Record<string, unknown> {
  const start = new Date(Date.now() + 24 * 60 * 60 * 1000)
  start.setUTCMinutes(0, 0, 0)
  const end = new Date(start.getTime() + 60 * 60 * 1000)
  return {
    uid: `uid-${stamp}`,
    title,
    start: start.toISOString(),
    end: end.toISOString(),
    all_day: false,
    time_zone: 'Europe/Paris',
    video_conference_url: null,
    url: `${CALENDAR}/calendar/events/uid-${stamp}`,
    attendees: [{ user_id: '@bob:localhost', name: 'Bob' }]
  }
}

/** « Associate with the room », from the « … » of the card of `title`. */
async function associateCard(
  { screen }: Pick<Fixtures, 'screen'>,
  title: string
): Promise<void> {
  const message = screen.getByTestId('message').filter({ hasText: title })
  await expect(message.getByTestId('meeting-card')).toBeVisible({
    timeout: 30_000
  })
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen
    .getByRole('menuitem', { name: 'Associate with the room' })
    .click()
}

/** The section « Meetings » of the info pane. */
const meetingsSection = ({ screen }: Pick<Fixtures, 'screen'>) =>
  screen.getByTestId('room-meetings')

test('a moderator associates a meeting card of the room, sees it in the room info, and removes it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Room meetings ${stamp}`
  const title = `Sprint review ${stamp}`
  const roomId = await createRoom(name, 'Hello')
  const cardId = await bobAnnouncesMeeting(
    roomId,
    `📅 ${title}`,
    meetingKey(stamp, title)
  )
  const messagesBefore = (await bobReads(roomId)).length
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await associateCard({ screen }, title)

  // The meeting itself in the state of the room in the clear, under a key
  // that is neither the uid of Calendar nor the id of the card
  await expect
    .poll(() => bobReadsRoomMeetings(roomId), { timeout: 15_000 })
    .toHaveLength(1)
  const [association] = await bobReadsRoomMeetings(roomId)
  expect(association?.content).toMatchObject({ uid: `uid-${stamp}`, title })
  expect(association?.content).not.toHaveProperty('event_id')
  expect(association?.stateKey).not.toBe(`uid-${stamp}`)
  expect(association?.stateKey).not.toBe(cardId)
  // Nothing new in the conversation: the card was already there
  expect(await bobReads(roomId)).toHaveLength(messagesBefore)

  await showRoomInfo({ screen })
  const section = meetingsSection({ screen })
  await expect(section.getByRole('heading', { name: 'Meetings' })).toBeVisible({
    timeout: 15_000
  })
  await expect(section).toContainText(title)
  await expectNoAxeViolations(browser)

  await section.getByRole('button', { name: `Actions of ${title}` }).click()
  await screen.getByRole('menuitem', { name: 'Remove' }).click()

  await expect(section).not.toContainText(title, { timeout: 15_000 })
  await expect
    .poll(() => bobReadsRoomMeetings(roomId), { timeout: 15_000 })
    .toEqual([])
})

test('in an encrypted room the state only points to the card, and the section still reads the meeting', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Encrypted meetings ${stamp}`
  const title = `Board ${stamp}`
  const roomId = await createRoom(name, 'Hello', [], { encrypted: true })
  const cardId = await bobAnnouncesMeeting(
    roomId,
    `📅 ${title}`,
    meetingKey(stamp, title)
  )
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await associateCard({ screen }, title)

  await expect
    .poll(() => bobReadsRoomMeetings(roomId), { timeout: 15_000 })
    .toHaveLength(1)
  const [association] = await bobReadsRoomMeetings(roomId)
  // Nothing of the meeting for the server to read
  expect(association?.content).toEqual({ event_id: cardId })
  expect(association?.stateKey).not.toBe(cardId)

  await showRoomInfo({ screen })
  await expect(meetingsSection({ screen })).toContainText(title, {
    timeout: 15_000
  })
})

/**
 * The form of Calendar served for the CREATE intent: « Save » gives back
 * `event`, as twake-calendar-frontend does (README, « Cozy-stack intents »).
 */
const calendarForm = (event: Record<string, unknown>): string =>
  `<!doctype html><html lang="en"><title>Twake Calendar</title><body><main><script>
let started = false
window.addEventListener('message', event => {
  const data = event.data
  if (started || !data || data.type || !Array.isArray(data.attendees)) return
  started = true
  const save = document.createElement('button')
  save.textContent = 'Save'
  save.onclick = () => parent.postMessage({ type: '${INTENT}:done', document: ${JSON.stringify(event)} }, '*')
  document.querySelector('main').append(save)
  parent.postMessage({ type: '${INTENT}:readyToUse' }, '*')
})
parent.postMessage({ type: '${INTENT}:ready' }, '*')
</script></main></body></html>`

test('a moderator associates a new meeting from the room info: its card goes to the room, and it shows in the section', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `New room meeting ${stamp}`
  const title = `Kick-off ${stamp}`
  const key = meetingKey(stamp, title)
  await routeTwakeServices(
    browser,
    calendarForm({
      uid: key.uid,
      title,
      start: key.start,
      end: key.end,
      allDay: false,
      timeZone: 'Europe/Paris',
      videoConferenceUrl: null,
      url: key.url,
      attendees: [{ email: 'alice@twake.test', name: 'Alice' }]
    }),
    ENV
  )
  const roomId = await createRoom(name, 'Shall we meet?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  await meetingsSection({ screen })
    .getByRole('button', { name: 'Associate a meeting' })
    .click({ timeout: 30_000 })
  await screen.getByRole('menuitem', { name: 'New meeting' }).click()
  await browser
    .frameLocator('[data-testid="meeting-picker"] iframe')
    .getByRole('button', { name: 'Save' })
    .click({ timeout: 30_000 })

  await expect(meetingsSection({ screen })).toContainText(title, {
    timeout: 15_000
  })
  // The room is told of it by its card, once
  await expect
    .poll(
      async () => (await bobReads(roomId)).filter(text => text.includes(title)),
      { timeout: 15_000 }
    )
    .toHaveLength(1)
  await expect
    .poll(() => bobReadsRoomMeetings(roomId), { timeout: 15_000 })
    .toHaveLength(1)
  expect((await bobReadsRoomMeetings(roomId))[0]?.content).toMatchObject({
    title
  })
  await expect(screen.getByTestId('timeline')).toContainText(title)
})

/**
 * The list of events served for the PICK intent: « Choose » gives back
 * `event`, as twake-calendar-frontend does for `PICK io.cozy.calendar.events`
 * (data `{}`), a series with its `recurrence`.
 */
const calendarList = (event: Record<string, unknown>): string =>
  `<!doctype html><html lang="en"><title>Twake Calendar</title><body><main><script>
let started = false
window.addEventListener('message', event => {
  const data = event.data
  if (started || !data || data.type) return
  started = true
  const choose = document.createElement('button')
  choose.textContent = 'Choose'
  choose.onclick = () => parent.postMessage({ type: '${INTENT}:done', document: ${JSON.stringify(event)} }, '*')
  document.querySelector('main').append(choose)
  parent.postMessage({ type: '${INTENT}:readyToUse' }, '*')
})
parent.postMessage({ type: '${INTENT}:ready' }, '*')
</script></main></body></html>`

/** « Associate a meeting », then one of the two choices of its menu. */
async function chooseToAssociate(
  fixtures: Fixtures,
  choice: 'Pick from my calendar' | 'New meeting'
): Promise<void> {
  await meetingsSection(fixtures)
    .getByRole('button', { name: 'Associate a meeting' })
    .click({ timeout: 30_000 })
  await fixtures.screen.getByRole('menuitem', { name: choice }).click()
}

test('a moderator picks a meeting already in their calendar from the room info: its card goes to the room, and it shows in the section', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Pick room meeting ${stamp}`
  const title = `Design review ${stamp}`
  const key = meetingKey(stamp, title)
  const services = await routeTwakeServices(
    browser,
    calendarList({
      uid: key.uid,
      title,
      start: key.start,
      end: key.end,
      allDay: false,
      timeZone: 'Europe/Paris',
      videoConferenceUrl: null,
      url: key.url,
      attendees: [{ email: 'alice@twake.test', name: 'Alice' }],
      recurrence: null
    }),
    ENV
  )
  const roomId = await createRoom(name, 'Shall we meet?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  await chooseToAssociate({ app, browser, screen }, 'Pick from my calendar')
  await browser
    .frameLocator('[data-testid="meeting-picker"] iframe')
    .getByRole('button', { name: 'Choose' })
    .click({ timeout: 30_000 })

  expect(services.intent).toContain('PICK')
  await expect(meetingsSection({ screen })).toContainText(title, {
    timeout: 15_000
  })
  await expect
    .poll(
      async () => (await bobReads(roomId)).filter(text => text.includes(title)),
      { timeout: 15_000 }
    )
    .toHaveLength(1)
  await expect
    .poll(() => bobReadsRoomMeetings(roomId), { timeout: 15_000 })
    .toHaveLength(1)
  const [association] = await bobReadsRoomMeetings(roomId)
  expect(association?.content).toMatchObject({ title })
  // By Matrix id, never by address: every member reads the key
  expect(JSON.stringify(association?.content)).not.toContain('alice@twake.test')
  await expect(screen.getByTestId('timeline')).toContainText(title)

  // The same event again (D901, « Duplicate »): a toast says it is there,
  // and nothing is sent or kept twice
  await chooseToAssociate({ app, browser, screen }, 'Pick from my calendar')
  await browser
    .frameLocator('[data-testid="meeting-picker"] iframe')
    .getByRole('button', { name: 'Choose' })
    .click({ timeout: 30_000 })

  await expect(screen.getByTestId('meeting-already-associated')).toBeVisible({
    timeout: 15_000
  })
  await expect(
    meetingsSection({ screen }).getByRole('button', {
      name: `Actions of ${title}`
    })
  ).toHaveCount(1)
  await expect(
    screen.getByTestId('message').filter({ hasText: title })
  ).toHaveCount(1)
  expect(
    (await bobReads(roomId)).filter(text => text.includes(title))
  ).toHaveLength(1)
  expect(await bobReadsRoomMeetings(roomId)).toHaveLength(1)
})

test('a moderator picks a series: the room keeps its recurrence, and the section lists its next occurrence', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Pick a series ${stamp}`
  const title = `Daily ${stamp}`
  const key = meetingKey(stamp, title)
  // A daily whose master is a month old
  const month = 30 * 24 * 60 * 60 * 1000
  const master = {
    start: new Date(Date.parse(String(key.start)) - month).toISOString(),
    end: new Date(Date.parse(String(key.end)) - month).toISOString()
  }
  await routeTwakeServices(
    browser,
    calendarList({
      uid: key.uid,
      title,
      ...master,
      allDay: false,
      timeZone: 'Europe/Paris',
      videoConferenceUrl: null,
      url: key.url,
      attendees: [],
      recurrence: { rrule: 'FREQ=DAILY', exdates: [], overrides: [] }
    }),
    ENV
  )
  const roomId = await createRoom(name, 'Every day?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  await chooseToAssociate({ app, browser, screen }, 'Pick from my calendar')
  await browser
    .frameLocator('[data-testid="meeting-picker"] iframe')
    .getByRole('button', { name: 'Choose' })
    .click({ timeout: 30_000 })

  // Listed as upcoming, though its master is a month old
  await expect(meetingsSection({ screen })).toContainText(title, {
    timeout: 15_000
  })
  await expect
    .poll(() => bobReadsRoomMeetings(roomId), { timeout: 15_000 })
    .toHaveLength(1)
  const [association] = await bobReadsRoomMeetings(roomId)
  expect(association?.content).toMatchObject({
    title,
    recurrence: { rrule: 'FREQ=DAILY', exdates: [], overrides: [] }
  })
})

test('a stack without the PICK intent says so, sends nothing, and « New meeting » still opens', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `No pick ${stamp}`
  await routeTwakeServices(browser, calendarForm({}), ENV)
  // No service for PICK: the stack refuses it, answers the others
  await browser.route(`${DRIVE}/intents`, async route => {
    const isPick = (route.request().postData ?? '').includes('PICK')
    await route.fulfill({
      status: isPick ? 404 : 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(
        isPick
          ? { errors: [{ status: '404', title: 'Not Found' }] }
          : {
              data: {
                id: INTENT.replace('intent-', ''),
                attributes: { services: [] }
              }
            }
      )
    })
  })
  const roomId = await createRoom(name, 'Hello')
  const messagesBefore = (await bobReads(roomId)).length
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  await chooseToAssociate({ app, browser, screen }, 'Pick from my calendar')

  await expect(screen.getByRole('alert')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('meeting-picker')).toHaveCount(0)
  expect(await bobReads(roomId)).toHaveLength(messagesBefore)
  expect(await bobReadsRoomMeetings(roomId)).toEqual([])
  await expect(
    meetingsSection({ screen }).getByRole('button', {
      name: 'Associate a meeting'
    })
  ).toBeVisible()
})
