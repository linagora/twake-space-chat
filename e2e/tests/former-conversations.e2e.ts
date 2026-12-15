import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn, type Fixtures } from './flows'
import { oldGroupsOfTwoWithStranger } from './rooms'

/*
 * Old groups of two become the person's direct message, their history never
 * moved (Clément, 2026-11-20; D758, D760). « Message » opens the group with
 * the latest message; an older group says the conversation continues in the
 * direct message, « Open » goes there; the direct message lists the earlier
 * conversations. Written, not run: the e2e run nightly only (D616).
 */

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

/** The room shown, from the address. */
async function shownRoomId({
  browser
}: Pick<Fixtures, 'browser'>): Promise<string> {
  const path = new URL(await browser.url()).pathname
  return decodeURIComponent(path.split('/rooms/')[1]?.split('/')[0] ?? '')
}

/** The rows of the list named after the person, as direct messages (no badge). */
function directRowsNamed(
  { browser }: Pick<Fixtures, 'browser'>,
  name: string
): Promise<number> {
  return browser.evaluate(
    (personName: string) =>
      Array.from(document.querySelectorAll('[data-testid="room-row"]')).filter(
        row =>
          row
            .querySelector('[data-testid="room-name"]')
            ?.textContent?.trim() === personName &&
          row.querySelector('[data-testid="room-kind-badge"]') === null
      ).length,
    name
  )
}

test('an old group of two becomes the direct message, the others point to it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const seed = await oldGroupsOfTwoWithStranger(stamp)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // « Message » on the profile opens the group with the latest message, its
  // history in place
  await app.open(
    `/rooms/${encodeURIComponent(seed.teamId)}?user=${encodeURIComponent(seed.strangerId)}`
  )
  await screen
    .getByTestId('profile-panel')
    .getByTestId('profile-message')
    .click({ timeout: 30_000 })
  await expect
    .poll(() => shownRoomId({ browser }), { timeout: 30_000 })
    .toBe(seed.newerGroupId)
  await expect(
    screen.getByTestId('message').filter({ hasText: `Newer words ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })
  // The group is a direct message now (no badge on its row: D760)…
  await expect
    .poll(
      () =>
        browser.evaluate(() => {
          const row = document.querySelector(
            '[data-testid="room-row"][aria-current="page"]'
          )
          return row
            ? row.querySelector('[data-testid="room-kind-badge"]') === null
            : null
        }),
      { timeout: 30_000 }
    )
    .toBe(true)
  // …and the only one for the person in the list: before, the empty direct
  // room was the one
  await expect
    .poll(() => directRowsNamed({ browser }, seed.strangerName), {
      timeout: 30_000
    })
    .toBe(1)

  // The older group keeps its history and its composer, under a banner that
  // points to the direct message
  await app.open(`/rooms/${encodeURIComponent(seed.olderGroupId)}`)
  await expect(
    screen.getByTestId('message').filter({ hasText: `Older words ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })
  await expect(
    screen.getByText(
      `Your conversation with ${seed.strangerName} continues in your direct message`
    )
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('composer-input')).toBeVisible()
  await screen.getByRole('button', { name: /^Open$/ }).click()
  await expect
    .poll(() => shownRoomId({ browser }), { timeout: 30_000 })
    .toBe(seed.newerGroupId)

  // The direct message lists the earlier conversations, the older group among
  // them, a link to it
  await expect(
    screen.getByText(`Earlier conversations with ${seed.strangerName}`)
  ).toBeVisible({ timeout: 30_000 })
  const hasLink = await browser.evaluate(
    (roomId: string) =>
      Array.from(document.querySelectorAll('a[href]')).some(link =>
        decodeURIComponent(link.getAttribute('href') ?? '').endsWith(
          `/rooms/${roomId}`
        )
      ),
    seed.olderGroupId
  )
  expect(hasLink).toBe(true)
  // Nothing was sent: the older group holds its two messages only
  await app.open(`/rooms/${encodeURIComponent(seed.olderGroupId)}`)
  await expect(
    screen.getByTestId('message').filter({ hasText: `Older answer ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('message')).toHaveCount(2)
})
