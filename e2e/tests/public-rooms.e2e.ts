// The planet inside the search of the room list, at its right (D206, D416,
// Dxxx): the spaces and channels of the public directory, joined with a press.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { createPublicRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the public groups are browsed and one is joined', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const space = `Plaza ${stamp}`
  const channel = `Agora ${stamp}`
  await createPublicRoom(space, { isSpace: true })
  await createPublicRoom(channel)
  await signIn(fixtures)

  // Inside the field, opposite the magnifier, not beside it (Swann)
  const [planet, field] = await Promise.all([
    screen.getByTestId('browse-public-rooms').boundingBox(),
    browser.locator('[data-testid="sidebar-search"] form').boundingBox()
  ])
  expect(planet?.x ?? 0).toBeGreaterThan(field?.x ?? 0)
  expect((planet?.x ?? 0) + (planet?.width ?? 0)).toBeLessThanOrEqual(
    (field?.x ?? 0) + (field?.width ?? 0)
  )

  await screen.getByTestId('browse-public-rooms').click()
  const dialog = screen.getByTestId('public-rooms-dialog')
  const rows = dialog.getByTestId('public-room-row')
  await expect(rows.filter({ hasText: space })).toBeVisible({
    timeout: 10_000
  })
  await expect(rows.filter({ hasText: channel })).toBeVisible()
  await expectNoAxeViolations(browser)

  // The search keeps the groups of that name only
  await screen.getByTestId('public-rooms-search').fill(`Agora ${stamp}`)
  await expect(rows.filter({ hasText: space })).toHaveCount(0)
  await rows.filter({ hasText: channel }).click()

  await expect(dialog).toHaveCount(0)
  await expect(
    screen.getByRole('heading', { level: 1, name: channel })
  ).toBeVisible({ timeout: 30_000 })
})
