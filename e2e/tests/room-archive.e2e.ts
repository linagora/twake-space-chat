// The archive of the rooms the user left (DECISION.md D76): a room left from
// the room list shows in the Settings, can be rejoined, then forgotten.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { alicePublicRoom, bobKicksAlice, bobRoomAliceJoined } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a left room is in the archive, is rejoined, left again, then forgotten', async fixtures => {
  const { screen } = fixtures
  const name = `Archive ${String(Date.now())}`
  await alicePublicRoom(name)
  await signIn(fixtures)
  const rowOf = screen.getByTestId('room-row').filter({ hasText: name })
  const leave = async (): Promise<void> => {
    await screen.getByRole('button', { name: `Options of ${name}` }).click()
    await screen.getByTestId('select-rooms').click()
    await screen.getByTestId('bulk-leave').click()
    await screen.getByTestId('confirm').click()
    await expect(rowOf).toHaveCount(0, { timeout: 30_000 })
  }
  const archived = screen.getByTestId('archived-room').filter({ hasText: name })
  const openArchive = async (): Promise<void> => {
    await screen.getByTestId('open-settings').click()
    await screen.getByTestId('open-archive').click()
  }

  await expect(rowOf).toBeVisible({ timeout: 30_000 })
  await leave()
  await openArchive()
  await expect(archived).toBeVisible({ timeout: 30_000 })

  await archived.getByTestId('archive-rejoin').click()
  await expect(screen.getByTestId('timeline')).toBeVisible({ timeout: 30_000 })
  await expect(rowOf).toBeVisible({ timeout: 30_000 })

  await leave()
  await openArchive()
  await expect(archived).toBeVisible({ timeout: 30_000 })
  await archived.getByTestId('archive-forget').click()
  await expect(archived).toHaveCount(0, { timeout: 30_000 })
})

test('a room the owner removes the user from is in the archive', async fixtures => {
  const { screen } = fixtures
  const name = `Kicked ${String(Date.now())}`
  const roomId = await bobRoomAliceJoined(name)
  await signIn(fixtures)
  const rowOf = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(rowOf).toBeVisible({ timeout: 30_000 })

  await bobKicksAlice(roomId)
  await expect(rowOf).toHaveCount(0, { timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-archive').click()
  await expect(
    screen.getByTestId('archived-room').filter({ hasText: name })
  ).toBeVisible({ timeout: 30_000 })
})
