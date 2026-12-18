import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the inbox groups unread rooms; marking one read removes it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const first = `Inbox A ${stamp}`
  const second = `Inbox B ${stamp}`
  await createRoom(first, `First ${stamp}`, [`First again ${stamp}`])
  await createRoom(second, `Second ${stamp}`)
  await signIn({ app, browser, screen })

  await screen.getByTestId('nav-activity').click()
  const rowA = screen.getByTestId('inbox-room').filter({ hasText: first })
  const rowB = screen.getByTestId('inbox-room').filter({ hasText: second })
  await expect(rowA).toBeVisible({ timeout: 30_000 })
  await expect(rowB).toBeVisible()
  await expect(rowB).toContainText(`Second ${stamp}`)

  const search = screen.getByTestId('activity-search')
  await search.fill(`second ${stamp}`)
  await expect(rowB).toBeVisible()
  await expect(rowA).toHaveCount(0)
  await search.fill(`nothing ${stamp}`)
  await expect(screen.getByTestId('activity-empty')).toBeVisible()
  await search.fill('')
  await expect(rowA).toBeVisible()

  const checkOpacity = (name: string): Promise<string> =>
    browser.evaluate(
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

  const markAll = screen.getByTestId('inbox-mark-all-read')
  await expect(markAll).toHaveAccessibleName('Mark all read')
  await expect(markAll).toHaveText('')
  await markAll.hover()
  await expect(screen.getByRole('tooltip')).toHaveText('Mark all read')
  const isTitleCut = (): Promise<boolean> =>
    browser.evaluate(() => {
      const title = document.querySelector<HTMLElement>(
        '[data-testid="activity"] h1, [data-testid="activity"] h2'
      )
      return title ? title.scrollWidth > title.clientWidth : true
    })
  expect(await isTitleCut()).toBe(false)

  await markAll.click()
  await expect(screen.getByTestId('inbox-room')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(markAll).toBeDisabled()
})
