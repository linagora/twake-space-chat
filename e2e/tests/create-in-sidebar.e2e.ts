// The Create flow takes the place of the room list while the open room stays
// in the centre (D232, updates D187); the contacts are the rows of the
// Contacts tab, and the list has no « Browse public groups ».
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a group is created from the left panel while a room stays open', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const room = `Stays ${stamp}`
  const name = `Made ${stamp}`
  await createRoom(room, `Hello ${stamp}`)
  await signIn(fixtures)
  await expect(screen.getByTestId('browse-public-rooms')).toHaveCount(0)
  await openRoom(fixtures, room)
  await expect(screen.getByText(`Hello ${stamp}`)).toBeVisible({
    timeout: 30_000
  })

  await screen.getByTestId('create-room').click()
  await expect(screen.getByTestId('create-hub')).toBeVisible()
  await expect(screen.getByTestId('room-list')).toHaveCount(0)
  // The conversation stays open beside the Create page
  await expect(screen.getByText(`Hello ${stamp}`)).toBeVisible()
  await expect(screen.getByTestId('create-contact').first()).toBeVisible({
    timeout: 30_000
  })

  await screen.getByTestId('create-group').click()
  await expect(screen.getByTestId('create-group-people')).toBeVisible()
  await expect(screen.getByText(`Hello ${stamp}`)).toBeVisible()
  await screen.getByTestId('create-group-next').click()
  await screen.getByTestId('create-name').fill(name)
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByRole('heading', { level: 1, name })).toBeVisible({
    timeout: 30_000
  })
})
