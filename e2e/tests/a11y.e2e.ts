import { test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import {
  openChildProject,
  seeNoAutoSignIn,
  showRoomInfo,
  signIn
} from './flows'
import { findRoomId } from './rooms'

// Every screen, in each theme, without one axe violation (phase 8)
for (const scheme of ['light', 'dark'] as const) {
  test(`every screen holds WCAG 2.1 AA in the ${scheme} theme`, async ({
    app,
    browser,
    screen
  }) => {
    // The choice MUI keeps on the device, set before the app reads it
    await browser.addInitScript((mode: string) => {
      localStorage.setItem('mui-mode', mode)
    }, scheme)

    // A first visit goes straight to the SSO: the login page shows only to a
    // visitor signed out on purpose, whose flag is set before the app loads
    await seeNoAutoSignIn({ browser })
    await app.open('/')
    await expect(screen.getByTestId('sign-in')).toBeVisible({ timeout: 30_000 })
    await expectNoAxeViolations(browser)

    await signIn({ app, browser, screen })
    await expect(screen.getByTestId('room-list')).toBeVisible({
      timeout: 30_000
    })
    await expectNoAxeViolations(browser)
    // Each surface follows the theme (the SearchBar of twake-mui did not):
    // its lightness is on the side of the scheme. axe skips placeholders
    const searchLightness = await browser.evaluate(() => {
      const field = document
        .querySelector('[role="navigation"] input')
        ?.closest('.MuiPaper-root')
      const rgb = field
        ? getComputedStyle(field).backgroundColor.match(/\d+/g)?.map(Number)
        : undefined
      return rgb ? (rgb[0] + rgb[1] + rgb[2]) / 3 : -1
    })
    expect(
      scheme === 'dark' ? searchLightness < 128 : searchLightness > 128
    ).toBe(true)

    // A room, its info panel, a thread, a profile
    await openChildProject({ app, screen })
    await showRoomInfo({ screen })
    await expect(screen.getByTestId('info-panel')).toBeVisible()
    await expectNoAxeViolations(browser)
    await screen.getByTestId('info-back').click()
    await screen.getByTestId('thread-card').click()
    await expect(screen.getByTestId('thread-panel')).toBeVisible()
    await expectNoAxeViolations(browser)
    const roomId = await findRoomId('Child project 1')
    await app.open(
      `/rooms/${encodeURIComponent(roomId)}?user=${encodeURIComponent('@bob:localhost')}`
    )
    await expect(screen.getByTestId('profile-panel')).toBeVisible({
      timeout: 30_000
    })
    await expectNoAxeViolations(browser)

    // The activity view, the dialog of creation, the sections of the settings
    await screen.getByTestId('nav-activity').click()
    await expect(screen.getByTestId('activity')).toBeVisible()
    await expectNoAxeViolations(browser)
    // The Create page, then the page of a new group (D75)
    // Activity replaces the room list (D185): back to it for the pen
    await screen.getByTestId('nav-chat').click()
    await screen.getByTestId('create-room').click()
    await expectNoAxeViolations(browser)
    await screen.getByTestId('create-group').click()
    // Its first step, the people to add, then its details
    await expect(screen.getByTestId('create-group-people')).toBeVisible()
    await expectNoAxeViolations(browser)
    await screen.getByTestId('create-group-next').click()
    await expect(screen.getByTestId('create-room-view')).toBeVisible()
    await expectNoAxeViolations(browser)
    await screen.getByTestId('create-cancel').click()
    await screen.getByTestId('open-settings').click()
    await expect(screen.getByTestId('profile-settings')).toBeVisible()
    await expectNoAxeViolations(browser)
    for (const section of [
      'notifications',
      'appearance',
      'security',
      'about'
    ]) {
      await screen.getByTestId(`open-${section}`).click()
      await expect(screen.getByTestId(`settings-${section}`)).toBeVisible()
      await expectNoAxeViolations(browser)
    }
  })
}
