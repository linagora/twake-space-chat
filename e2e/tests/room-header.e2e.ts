// The header of a conversation (D75, D186): its « … » menu, blocking the
// other person of a direct message, deleting a chat for oneself, and the
// banner that adds the other person to the contacts.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { aliceDirectRoomWithStranger, bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user blocks the other person of a direct message, then unblocks them from the bar', async fixtures => {
  const { screen, app } = fixtures
  const { roomId } = await aliceDirectRoomWithStranger()
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })

  await screen.getByTestId('header-more').click()
  await expect(screen.getByTestId('menu-view-contact')).toBeVisible()
  await screen.getByTestId('menu-more').click()
  await screen.getByTestId('menu-block').click()
  await screen.getByTestId('confirm').click()

  // The composer gives way to « Unblock user »
  await expect(screen.getByTestId('unblock-bar')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('composer-input')).toHaveCount(0)

  await screen.getByTestId('unblock-user').click()
  const dialog = screen.getByRole('dialog', { name: /^Unblock .+\?$/ })
  await expect(dialog).toContainText(
    "They won't be notified that you unblocked them."
  )
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(screen.getByTestId('unblock-bar')).toBeVisible()

  await screen.getByTestId('unblock-user').click()
  await screen.getByTestId('confirm').click()
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('unblock-bar')).toHaveCount(0)
})

test('a user deletes a chat for themselves: it leaves the list and its history, until a new message', async fixtures => {
  const { screen, app } = fixtures
  const stamp = String(Date.now())
  const name = `Delete ${stamp}`
  const roomId = await createRoom(name, `Old ${stamp}`)
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await expect(screen.getByTestId('timeline')).toContainText(`Old ${stamp}`, {
    timeout: 30_000
  })

  await screen.getByTestId('header-more').click()
  await screen.getByTestId('menu-more').click()
  await screen.getByTestId('menu-delete-chat').click()
  await expect(
    screen.getByRole('dialog', { name: 'Delete this chat?' })
  ).toContainText('the other members keep it')
  await screen.getByTestId('confirm').click()

  // Gone from the list, history hidden when the room is opened by its link
  const row = screen
    .getByTestId('room-row')
    .filter({ has: screen.getByText(name, { exact: true }) })
  await expect(row).toHaveCount(0, { timeout: 30_000 })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('timeline')).not.toContainText(`Old ${stamp}`)

  // A newer message brings the room back, without the old history
  await bobSays(roomId, `New ${stamp}`)
  await expect(row).toHaveCount(1, { timeout: 30_000 })
  await expect(screen.getByTestId('timeline')).toContainText(`New ${stamp}`, {
    timeout: 30_000
  })
  await expect(screen.getByTestId('timeline')).not.toContainText(`Old ${stamp}`)
})

test('a direct message with someone outside the contacts offers to add them', async fixtures => {
  const { screen, app } = fixtures
  const { roomId } = await aliceDirectRoomWithStranger()
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)

  const banner = screen.getByTestId('add-contact-banner')
  await expect(banner).toContainText('to contacts', { timeout: 30_000 })
  await screen.getByTestId('add-contact').click()
  await expect(banner).toHaveCount(0, { timeout: 30_000 })

  // The menu now offers to remove them
  await screen.getByTestId('header-more').click()
  await expect(screen.getByTestId('menu-contact')).toContainText(
    'Remove from contacts'
  )
})

test('« Medias » of the header menu opens the info on its Media tab (D188)', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const name = `Medias ${stamp}`
  await createRoom(name, `Hello ${stamp}`)
  await signIn(fixtures)
  await openRoom(fixtures, name)

  await screen.getByTestId('header-more').click()
  await screen.getByTestId('menu-medias').click()
  // A group opens on Members otherwise: here on Media
  await expect(screen.getByTestId('info-tab-media')).toHaveAttribute(
    'aria-selected',
    'true'
  )
})
