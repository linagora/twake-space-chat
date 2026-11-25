// The meetings associated with a room (lot 3 of « Meetings in Chat », Clément,
// 2026-11-20 and 2026-11-25): a section « Meetings » in the info pane of the
// room, fed by one state event `app.twake.chat.meeting` per meeting, its state
// key an opaque random id. In a room in the clear the state holds the meeting
// as the card reads it; in an encrypted room it only points to the encrypted
// card (`{ event_id }`), so that the server never reads the meeting.
//
// The stack has no Twake Calendar: a card is seeded as « Schedule a meeting »
// sends it (bob, through the API) and associated from its « … »; « Associate
// a meeting » of the section goes through a stub of the CREATE intent, as
// schedule-meeting.e2e.ts does (`routeTwakeServices`).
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
import { INTENT, routeTwakeServices } from './twakeServices'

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
  { screen }: Fixtures,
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
const meetingsSection = ({ screen }: Fixtures) =>
  screen.getByTestId('room-meetings')

test('a moderator associates a meeting card of the room, sees it in the room info, and removes it', async fixtures => {
  const { screen } = fixtures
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
  await signIn(fixtures)
  await openRoom(fixtures, name)

  await associateCard(fixtures, title)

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

  await showRoomInfo(fixtures)
  const section = meetingsSection(fixtures)
  await expect(section.getByRole('heading', { name: 'Meetings' })).toBeVisible({
    timeout: 15_000
  })
  await expect(section).toContainText(title)
  await expectNoAxeViolations(fixtures.browser)

  await section.getByRole('button', { name: `Actions of ${title}` }).click()
  await screen.getByRole('menuitem', { name: 'Remove' }).click()

  await expect(section).not.toContainText(title, { timeout: 15_000 })
  await expect
    .poll(() => bobReadsRoomMeetings(roomId), { timeout: 15_000 })
    .toEqual([])
})

test('in an encrypted room the state only points to the card, and the section still reads the meeting', async fixtures => {
  const stamp = String(Date.now())
  const name = `Encrypted meetings ${stamp}`
  const title = `Board ${stamp}`
  const roomId = await createRoom(name, 'Hello', [], { encrypted: true })
  const cardId = await bobAnnouncesMeeting(
    roomId,
    `📅 ${title}`,
    meetingKey(stamp, title)
  )
  await signIn(fixtures)
  await openRoom(fixtures, name)

  await associateCard(fixtures, title)

  await expect
    .poll(() => bobReadsRoomMeetings(roomId), { timeout: 15_000 })
    .toHaveLength(1)
  const [association] = await bobReadsRoomMeetings(roomId)
  // Nothing of the meeting for the server to read
  expect(association?.content).toEqual({ event_id: cardId })
  expect(association?.stateKey).not.toBe(cardId)

  await showRoomInfo(fixtures)
  await expect(meetingsSection(fixtures)).toContainText(title, {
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

test('a moderator associates a new meeting from the room info: its card goes to the room, and it shows in the section', async fixtures => {
  const { browser, screen } = fixtures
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
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await showRoomInfo(fixtures)

  await meetingsSection(fixtures)
    .getByRole('button', { name: 'Associate a meeting' })
    .click({ timeout: 30_000 })
  await browser
    .frameLocator('[data-testid="meeting-picker"] iframe')
    .getByRole('button', { name: 'Save' })
    .click({ timeout: 30_000 })

  await expect(meetingsSection(fixtures)).toContainText(title, {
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
