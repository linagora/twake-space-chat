// The person of an Activity row is drawn as a row of Contacts (fb-activity-row):
// same avatar size and same left offset.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { bobMentionsAlice, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the avatar of an Activity row sits as that of a Contacts row', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`Aligned ${stamp}`, `Hello ${stamp}`)
  await bobMentionsAlice(roomId, `alice, look ${stamp}`)
  await signIn(fixtures)

  // The avatar of the first row of a kind
  const measure = (testId: string, text: string | null): Promise<unknown> =>
    browser.evaluate(
      ([id, hasText]) => {
        const row = [
          ...document.querySelectorAll(`[data-testid="${id}"]`)
        ].find(each => hasText === null || each.textContent?.includes(hasText))
        const box = row
          ?.querySelector('.MuiAvatar-root')
          ?.getBoundingClientRect()
        const r = row?.getBoundingClientRect()
        const n = row?.querySelector('.MuiTypography-root')
        const st = n ? getComputedStyle(n) : null
        return {
          x: box?.x,
          width: box?.width,
          height: box?.height,
          avTop: (box?.y ?? 0) - (r?.y ?? 0),
          nameX: n?.getBoundingClientRect().x,
          fs: st?.fontSize,
          fw: st?.fontWeight,
          ls: st?.letterSpacing
        }
      },
      [testId, text]
    )

  await screen.getByTestId('nav-activity').click()
  const mention = screen
    .getByTestId('activity-mention')
    .filter({ hasText: stamp })
  await expect(mention).toBeVisible({ timeout: 30_000 })
  const inActivity = await measure('activity-mention', stamp)

  await screen.getByTestId('nav-contacts').click()
  await expect(screen.getByTestId('contact').first()).toBeVisible({
    timeout: 30_000
  })
  const inContacts = await measure('contact', null)

  expect(inActivity).toEqual(inContacts)
})
