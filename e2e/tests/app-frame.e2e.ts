import { test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { createRoom } from './rooms'
import { HOME_APP, routeTwakeServices } from './twakeServices'

// The frame of Twake Chat (D29): the app bar above and the bottom bar under the list, always drawn; a
// button without an action of the app is shown disabled
test('the app bar and the bottom bar frame the chat, their buttons wired or disabled', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const name = `Frame ${stamp}`
  await createRoom(name, `framed ${stamp}`)
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // One banner, with the logo; the bottom bar is a navigation of its own
  await expect(
    screen.getByRole('banner').getByRole('img', { name: 'Twake Chat' })
  ).toBeVisible()
  const rail = screen.getByRole('navigation', { name: 'Sections' })
  await expect(rail).toBeVisible()
  await expect(
    screen.getByRole('navigation', { name: 'Conversations' })
  ).toBeVisible()
  await expect(screen.getByTestId('nav-chat')).toHaveAttribute(
    'aria-current',
    'page'
  )

  // Nothing behind them yet: shown, disabled
  await expect(rail.getByRole('button', { name: 'Contacts' })).toBeEnabled()
  // Help opens a menu (D379): the shortcuts, support (disabled without a
  // contact in the well-known) and About
  await screen.getByTestId('app-bar-help').click()
  await expect(screen.getByTestId('help-contact-support')).toBeVisible()
  await screen.getByTestId('help-shortcuts').click()
  await expect(screen.getByTestId('shortcuts-list')).toContainText('F6')
  await expectNoAxeViolations(fixtures.browser)
  await fixtures.browser.keyboard.press('Escape')
  await screen.getByTestId('app-bar-help').click()
  await screen.getByTestId('help-about').click()
  await expect(screen.getByTestId('about-version')).toContainText('Version')
  await fixtures.browser.keyboard.press('Escape')
  await expect(screen.getByTestId('app-bar-apps')).toBeDisabled()

  // Settings opens the settings screen (D32), Chat comes back
  await screen.getByTestId('open-settings').click()
  await expect(screen.getByTestId('open-notifications')).toBeVisible()
  await expect(screen.getByTestId('open-settings')).toHaveAttribute(
    'aria-current',
    'page'
  )
  await expectNoAxeViolations(fixtures.browser)
  await screen.getByTestId('nav-chat').click()

  // « My profile » shows the profile of the user in the side pane of a room
  await openRoom(fixtures, name)
  // The room screen is another frame: wait for it before opening a menu
  await expect(screen.getByTestId('timeline')).toContainText(`framed ${stamp}`)
  // The frame fills the window: the panes scroll, never the page (a hidden
  // status once stood a window high and pushed it down)
  const overflow = await fixtures.browser.evaluate(
    () => document.documentElement.scrollHeight - window.innerHeight
  )
  expect(overflow).toBe(0)
  // The info panel, taller than the window, scrolls itself, not the page
  // (the card once hid its overflow)
  await fixtures.browser.setViewport({ width: 1280, height: 480 })
  await showRoomInfo(fixtures)
  await expect(screen.getByTestId('info-panel')).toBeVisible()
  const pane = await fixtures.browser.evaluate(() => {
    // The side pane that holds it (D192)
    const side = document.querySelector<HTMLElement>(
      '[data-testid="info-panel"]'
    )?.parentElement
    if (!side) return null
    side.scrollTop = side.scrollHeight
    return {
      scrolled: side.scrollTop,
      page: document.documentElement.scrollHeight - window.innerHeight,
      // At its end, the wheel stays there: the page does not bounce
      overscroll: getComputedStyle(document.documentElement).overscrollBehaviorY
    }
  })
  expect(pane?.scrolled).toBeGreaterThan(0)
  expect(pane?.page).toBe(0)
  expect(pane?.overscroll).toBe('none')
  await fixtures.browser.setViewport({ width: 1280, height: 720 })
  await screen.getByTestId('app-bar-account').click()
  await expect(screen.getByTestId('account-sign-out')).toBeVisible()
  await screen.getByTestId('open-my-profile').click()
  await expect(screen.getByRole('complementary')).toContainText(
    '@alice:localhost'
  )
  await expectNoAxeViolations(fixtures.browser)
})

test('on a phone, the arrow of the filters stays inside the screen', async fixtures => {
  const { browser, screen } = fixtures
  await browser.setViewport({ width: 360, height: 700 })
  await signIn(fixtures)
  const more = screen.getByTestId('room-view-more')
  await expect(more).toBeVisible({ timeout: 30_000 })
  const box = (await more.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(360)
})

test('on a phone, the bottom bar shows with the room list only', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const name = `Frame narrow ${stamp}`
  await browser.setViewport({ width: 360, height: 700 })
  await createRoom(name, `narrow ${stamp}`)
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByRole('banner')).toBeVisible()
  await expect(screen.getByTestId('nav-chat')).toBeVisible()

  await openRoom(fixtures, name)
  await expect(screen.getByTestId('timeline')).toContainText(`narrow ${stamp}`)
  await expect(screen.getByTestId('nav-chat')).toBeHidden()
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

// With a Twake platform (D64), the bar is the platform's: the sign-in at the
// Twake SSO happens on the way, and its « Log out » signs out of Chat
test('with a Twake platform, the bar of the platform frames the chat and logs out of it', async fixtures => {
  const { browser, screen } = fixtures
  const services = await routeTwakeServices(browser, '<!doctype html>')
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // The platform took the id token in exchange for its own
  const bar = screen.getByTestId('twake-bar')
  await expect(bar).toHaveAttribute('data-status', 'ready', {
    timeout: 30_000
  })
  expect(services.exchanged).toContain('"exchange_type":"app"')
  await expect(screen.getByRole('banner')).toHaveCount(1)
  await expect(screen.getByTestId('app-bar-help')).toHaveCount(0)
  await expect(bar.getByRole('img', { name: 'Twake Chat' })).toBeVisible()
  await expect(bar.getByRole('link', { name: 'Home' })).toHaveAttribute(
    'href',
    HOME_APP
  )
  // The bottom bar stays with the platform bar
  await expect(screen.getByTestId('nav-chat')).toBeVisible()
  await expectNoAxeViolations(browser)

  // Without the account menu of Chat, the status is set from the profile
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('profile-set-status').click()
  await expect(screen.getByTestId('status-field')).toBeVisible()
  await fixtures.browser.keyboard.press('Escape')
  await expect(screen.getByTestId('status-field')).toHaveCount(0)
  await screen.getByTestId('twake-bar-user-button').click()
  await screen.getByTestId('twake-bar-logout').click()
  await expect(screen.getByTestId('sign-in')).toBeVisible({ timeout: 30_000 })
})

test('the bar of the platform shows on a reload where the Twake SSO answers after the account', async fixtures => {
  const { browser, screen } = fixtures
  const services = await routeTwakeServices(browser, '<!doctype html>')
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('twake-bar')).toBeVisible()

  // Under the 3 s after which the page leaves for the SSO (D511)
  services.ssoDelayMs = 2_000
  await browser.reload()
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('twake-bar')).toBeVisible()
  await expect(screen.getByTestId('app-bar-help')).toHaveCount(0)
  await expectNoAxeViolations(browser)
})

// The bottom bar under the room list (D182): Contacts, Activity, Chat,
// Settings; Activity is its bell, left of Chat (D654)
test('the bottom bar moves between Contacts, Activity, Settings and Chat', async fixtures => {
  const { screen, browser } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  const bar = screen.getByRole('navigation', { name: 'Sections' })
  await expect(bar.getByRole('button')).toHaveCount(4)
  // The chips of Library Twake (D221): pills with a line around
  const chip = await browser.evaluate(() => {
    const all = document.querySelector('[data-testid="room-view-all"]')
    if (!all) throw new Error('no chip')
    const style = getComputedStyle(all)
    return { radius: style.borderTopLeftRadius, border: style.borderTopWidth }
  })
  expect(chip).toEqual({ radius: '100px', border: '0px' })

  await screen.getByTestId('nav-contacts').click()
  await expect(screen.getByTestId('contacts')).toBeVisible()
  await expect(screen.getByTestId('nav-contacts')).toHaveAttribute(
    'aria-current',
    'page'
  )
  // Activity is a tab of the bottom bar, left of Chat (D654)
  await screen.getByTestId('nav-activity').click()
  await expect(screen.getByTestId('activity')).toBeVisible()
  await expect(screen.getByTestId('nav-activity')).toHaveAttribute(
    'aria-current',
    'page'
  )
  await screen.getByTestId('open-settings').click()
  await expect(screen.getByTestId('open-notifications')).toBeVisible()
  await screen.getByTestId('nav-chat').click()
  await expect(screen.getByTestId('room-list')).toBeVisible()
  await expect(screen.getByTestId('nav-chat')).toHaveAttribute(
    'aria-current',
    'page'
  )
  await expectNoAxeViolations(fixtures.browser)
})
