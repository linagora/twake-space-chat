// Issue #1479: the « … » of the header said « Room info » and the panel it
// opened was titled « Group info ». The item and the panel use the same
// words (D188 titles the panel; D75, D186 the menu).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoomAlone, createSpaceWithChannel } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the menu of a group says « Group info », and so does the panel it opens', async ({
  app,
  browser,
  screen
}) => {
  const name = `Label group ${String(Date.now())}`
  await createRoomAlone(name, 'Which words?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('header-more').click()
  const item = screen.getByRole('menuitem', { name: 'Group info' })
  await expect(item).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByRole('menuitem', { name: 'Room info' })).toHaveCount(
    0
  )
  await item.click()

  await expect(
    screen
      .getByTestId('info-panel')
      .getByRole('heading', { name: 'Group info' })
  ).toBeVisible({ timeout: 30_000 })
})

test('the menu of a channel of a space says « Channel info », and so does the panel it opens', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const { channelId } = await createSpaceWithChannel(
    `Label space ${stamp}`,
    `Label channel ${stamp}`
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(`/rooms/${encodeURIComponent(channelId)}`)
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })

  await screen.getByTestId('header-more').click()
  const item = screen.getByRole('menuitem', { name: 'Channel info' })
  await expect(item).toBeVisible({ timeout: 30_000 })
  await item.click()

  await expect(
    screen
      .getByTestId('info-panel')
      .getByRole('heading', { name: 'Channel info' })
  ).toBeVisible({ timeout: 30_000 })
})
