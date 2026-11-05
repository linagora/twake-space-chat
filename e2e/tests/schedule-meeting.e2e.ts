// « Schedule a meeting » of a room (D575): the form of Twake Calendar, in a
// tab, with the other members invited. Calendar itself is never loaded.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user schedules a meeting from a room, its members invited in Twake Calendar', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Meeting ${stamp}`, 'Shall we meet?')
  await signIn(fixtures)
  await openRoom(fixtures, `Meeting ${stamp}`)
  // Keeps where the tab goes, without leaving for a server that does not exist
  await browser.evaluate(() => {
    const tab = { opener: window, location: { href: '' } }
    Object.assign(window, { calendarTab: tab, open: () => tab })
  })

  await screen.getByTestId('header-more').click()
  await screen.getByRole('menuitem', { name: 'Schedule a meeting' }).click()

  await expect
    .poll(() =>
      browser.evaluate(
        () =>
          (window as unknown as { calendarTab: { location: { href: string } } })
            .calendarTab.location.href
      )
    )
    .toBe('https://calendar.twake.test/newEvent?attendee=bob%40twake.test')
})
