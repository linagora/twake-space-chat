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

  await signIn({ app, browser, screen }, 'bob')
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await expect(screen.getByTestId('info-search')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('room-meetings-associate')).not.toBeVisible()
  expect(await meetingLevel(roomId)).toBeNull()

  await signIn({ app, browser, screen }, 'alice')
  await openRoom({ screen }, name)
  await expect.poll(() => meetingLevel(roomId), { timeout: 30_000 }).toBe(50)

  await signIn({ app, browser, screen }, 'bob')
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await expect(screen.getByTestId('room-meetings-associate')).toBeVisible({
    timeout: 30_000
  })
})
