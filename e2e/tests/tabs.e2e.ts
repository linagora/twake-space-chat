// Several tabs of one browser share one Matrix client, in a shared worker
// (DECISION.md D19): a second tab opens signed in, without the SSO and
// without « another tab uses Twake Chat », and both stay live.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

declare global {
  interface Window {
    secondTab?: Window | null
  }
}

test('a second tab opens signed in, and both tabs stay live', async fixtures => {
  const { browser, screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // The second tab: same origin, so this page reads what it shows
  await browser.evaluate(() => {
    window.secondTab = window.open('/', '_blank')
  })
  const secondTabShows = (testId: string): Promise<boolean> =>
    browser.evaluate(
      id =>
        window.secondTab?.location.origin === window.location.origin &&
        window.secondTab.document.querySelector(`[data-testid="${id}"]`) !==
          null,
      testId
    )
  await expect
    .poll(() => secondTabShows('room-list'), { timeout: 30_000 })
    .toBe(true)
  expect(await secondTabShows('sign-in')).toBe(false)
  expect(await secondTabShows('other-tab')).toBe(false)

  // A room made now shows in both: the one client serves both tabs
  const name = `Two tabs ${String(Date.now())}`
  await createRoom(name, `Seen twice ${name}`)
  await expect(
    screen.getByTestId('room-row').filter({ hasText: name })
  ).toBeVisible({ timeout: 30_000 })
  await expect
    .poll(
      () =>
        browser.evaluate(
          roomName =>
            [
              ...(window.secondTab?.document.querySelectorAll(
                '[data-testid="room-row"]'
              ) ?? [])
            ].some(row => row.textContent.includes(roomName)),
          name
        ),
      { timeout: 30_000 }
    )
    .toBe(true)

  // The first tab goes on once the second closes
  await browser.evaluate(() => {
    window.secondTab?.close()
  })
  const after = `After the second tab ${String(Date.now())}`
  await createRoom(after, `Still live ${after}`)
  await expect(
    screen.getByTestId('room-row').filter({ hasText: after })
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('other-tab')).toHaveCount(0)
})
