import { test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

// The frame of Twake Chat (D29): the app bar and the rail, always drawn; a
// button without an action of the app is shown disabled
test('the app bar and the rail frame the chat, their buttons wired or disabled', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const name = `Frame ${stamp}`
  await createRoom(name, `framed ${stamp}`)
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // One banner, with the logo; the rail is a navigation of its own
  await expect(
    screen.getByRole('banner').getByRole('img', { name: 'Twake Chat' })
  ).toBeVisible()
  const rail = screen.getByRole('navigation', { name: 'Sections' })
  await expect(rail).toBeVisible()
  await expect(
    screen.getByRole('navigation', { name: 'Conversations' })
  ).toBeVisible()
  await expect(screen.getByTestId('rail-discussions')).toHaveAttribute(
    'aria-current',
    'page'
  )

  // Nothing behind them yet: shown, disabled
  await expect(rail.getByRole('button', { name: 'Contacts' })).toBeDisabled()
  await expect(screen.getByTestId('app-bar-help')).toBeDisabled()
  await expect(screen.getByTestId('app-bar-apps')).toBeDisabled()

  // Settings opens the settings screen (D32), Discussions comes back
  await screen.getByTestId('open-settings').click()
  await expect(screen.getByTestId('open-notifications')).toBeVisible()
  await expect(screen.getByTestId('open-settings')).toHaveAttribute(
    'aria-current',
    'page'
  )
  await expectNoAxeViolations(fixtures.browser)
  await screen.getByTestId('rail-discussions').click()

  // « My profile » shows the profile of the user in the side pane of a room
  await openRoom(fixtures, name)
  // The room screen is another frame: wait for it before opening a menu
  await expect(screen.getByTestId('timeline')).toContainText(`framed ${stamp}`)
  await screen.getByTestId('app-bar-account').click()
  await expect(screen.getByTestId('account-sign-out')).toBeVisible()
  await screen.getByTestId('open-my-profile').click()
  await expect(screen.getByRole('complementary')).toContainText(
    '@alice:localhost'
  )
  await expectNoAxeViolations(fixtures.browser)
})

test('on a phone, the rail shows with the room list only', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const name = `Frame narrow ${stamp}`
  await browser.setViewport({ width: 360, height: 700 })
  await createRoom(name, `narrow ${stamp}`)
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByRole('banner')).toBeVisible()
  await expect(screen.getByTestId('rail-discussions')).toBeVisible()

  await openRoom(fixtures, name)
  await expect(screen.getByTestId('timeline')).toContainText(`narrow ${stamp}`)
  await expect(screen.getByTestId('rail-discussions')).toBeHidden()
  await expect(screen.getByRole('banner')).toBeVisible()
  await expectNoAxeViolations(browser)

  // The settings (D32): their sections first, then one of them, and back
  await screen.getByTestId('back-to-list').click()
  await screen.getByTestId('open-settings').click()
  await expect(screen.getByTestId('open-about')).toBeVisible()
  await expect(screen.getByTestId('settings-notifications')).toHaveCount(0)
  await screen.getByTestId('open-about').click()
  await expect(screen.getByTestId('app-version')).toBeVisible()
  await expect(screen.getByTestId('open-about')).toBeHidden()
  await expectNoAxeViolations(browser)
  await screen.getByTestId('back-to-list').click()
  await expect(screen.getByTestId('open-about')).toBeVisible()
})
