// The inbox of the activity view (DECISION.md D57): the unread rooms with
// their count and last message; marking one read removes it, « Mark all
// as read » all of them.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the inbox groups unread rooms; marking one read removes it', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const first = `Inbox A ${stamp}`
  const second = `Inbox B ${stamp}`
  await createRoom(first, `First ${stamp}`, [`First again ${stamp}`])
  await createRoom(second, `Second ${stamp}`)
  await signIn(fixtures)

  await screen.getByTestId('nav-activity').click()
  const rowA = screen.getByTestId('inbox-room').filter({ hasText: first })
  const rowB = screen.getByTestId('inbox-room').filter({ hasText: second })
  await expect(rowA).toBeVisible({ timeout: 30_000 })
  await expect(rowB).toBeVisible()
  await expect(rowB).toContainText(`Second ${stamp}`)

  // The search above the chips keeps the lines that hold every word typed
  // (sidebar of Library Twake)
  const search = screen.getByTestId('activity-search')
  await search.fill(`second ${stamp}`)
  await expect(rowB).toBeVisible()
  await expect(rowA).toHaveCount(0)
  await search.fill(`nothing ${stamp}`)
  await expect(screen.getByTestId('activity-empty')).toBeVisible()
  await search.fill('')
  await expect(rowA).toBeVisible()

  // The check of a row shows on its hover only, not on every row
  const checkOpacity = (name: string): Promise<string> =>
    fixtures.browser.evaluate(
      text =>
        getComputedStyle(
          [...document.querySelectorAll('[data-testid="inbox-room"]')]
            .find(row => row.textContent.includes(text))!
            .querySelector('.MuiListItemSecondaryAction-root')!
        ).opacity,
      name
    )
  await rowA.hover()
  expect(await checkOpacity(first)).toBe('1')
  expect(await checkOpacity(second)).toBe('0')

  await rowA.getByTestId('inbox-mark-read').click()
  await expect(rowA).toHaveCount(0)
  await expect(rowB).toBeVisible()

  // « Mark all as read » empties it, then has nothing left to do
  const markAll = screen.getByTestId('inbox-mark-all-read')
  await markAll.click()
  // Every unread room of the shared stack, not only these two
  await expect(screen.getByTestId('inbox-room')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(markAll).toBeDisabled()
})
