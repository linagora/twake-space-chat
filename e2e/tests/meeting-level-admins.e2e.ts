// An Admin may associate a meeting with a room made on ng, where Synapse
// rewrites the power levels of a new room: state_default 100, admins at 80,
// and `app.twake.chat.meeting` missing from `events`, so that only the
// owner could change the meetings. When the owner opens the room, the app
// puts the state of the meetings at the level of a moderator (50), and the
// admin sees « Associate a meeting » (fix/meeting-level-admins).
// The stack has no Twake Calendar: its URL is given by `routeTwakeServices`,
// as room-meetings.e2e.ts does. A direct message (both members at 10) is not
// written here: the helpers of the suite only make encrypted ones, which
// have no Scribe nor, on ng, this level.
// Written, never run on a pull request: the suite runs every night (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { createRoom, login, putRoomState, readRoomState } from './rooms'
import { routeTwakeServices } from './twakeServices'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const MEETING = 'app.twake.chat.meeting'
const ENV = ["window.TWAKE_CALENDAR_URL = 'https://calendar.twake.test'"]

/** The power levels of a room as ng leaves them: bob an admin at 80. */
async function ngLevels(roomId: string): Promise<void> {
  const alice = await login('alice')
  const levels = (await readRoomState(roomId, 'm.room.power_levels', '')) ?? {}
  const events = {
    ...(levels.events as Record<string, number> | undefined)
  }
  delete events[MEETING]
  await putRoomState(alice, roomId, 'm.room.power_levels', '', {
    ...levels,
    state_default: 100,
    users: {
      ...(levels.users as Record<string, number> | undefined),
      '@alice:localhost': 100,
      '@bob:localhost': 80
    },
    events
  })
}

/** The level the room asks to send the state of the meetings; null for none. */
async function meetingLevel(roomId: string): Promise<number | null> {
  const levels = await readRoomState(roomId, 'm.room.power_levels', '')
  const events = levels?.events as Record<string, number> | undefined
  return events?.[MEETING] ?? null
}

test('an admin below state_default cannot associate a meeting until the owner has opened the room', async ({
  app,
  browser,
  screen
}) => {
  const name = `Admin meetings ${String(Date.now())}`
  await routeTwakeServices(browser, undefined, ENV)
  const roomId = await createRoom(name, 'Hello')
  await ngLevels(roomId)
  expect(await meetingLevel(roomId)).toBeNull()

  // Before: bob, an admin at 80, may not (the level is 100)
  await signIn({ app, browser, screen }, 'bob')
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await expect(screen.getByTestId('info-search')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('room-meetings-associate')).not.toBeVisible()
  expect(await meetingLevel(roomId)).toBeNull()

  // The owner opens the room: the state of the meetings goes to 50
  await signIn({ app, browser, screen }, 'alice')
  await openRoom({ screen }, name)
  await expect.poll(() => meetingLevel(roomId), { timeout: 30_000 }).toBe(50)

  // After: bob may
  await signIn({ app, browser, screen }, 'bob')
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await expect(screen.getByTestId('room-meetings-associate')).toBeVisible({
    timeout: 30_000
  })
})
