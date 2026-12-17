import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn, type Fixtures } from './flows'
import { oldGroupsOfTwoWithStranger } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

async function shownRoomId({
  browser
}: Pick<Fixtures, 'browser'>): Promise<string> {
  const path = new URL(await browser.url()).pathname
  return decodeURIComponent(path.split('/rooms/')[1]?.split('/')[0] ?? '')
}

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
  await expect
    .poll(() => directRowsNamed({ browser }, seed.strangerName), {
      timeout: 30_000
    })
    .toBe(1)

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
  await app.open(`/rooms/${encodeURIComponent(seed.olderGroupId)}`)
  await expect(
    screen.getByTestId('message').filter({ hasText: `Older answer ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('message')).toHaveCount(2)
})
