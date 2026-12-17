// The planet inside the search of the room list, at its right (D206, D416,
// Dxxx): the spaces and channels of the public directory, joined with a press.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { bobUnlistedRoom, createPublicRoom, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the public groups are browsed and one is joined', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Plaza ${stamp}`
  const channel = `Agora ${stamp}`
  await createPublicRoom(space, { isSpace: true })
  await createPublicRoom(channel)
  await signIn({ app, browser, screen })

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
  const search = dialog.getByTestId('public-rooms-search')
  await expect(search).toHaveAttribute('placeholder', 'Search')
  await search.fill(`No public group ${stamp}`)
  await expect(dialog.getByText('Nothing here yet')).toBeVisible()
  await search.fill(`Agora ${stamp}`)
  await expect(rows.filter({ hasText: space })).toHaveCount(0)
  await rows.filter({ hasText: channel }).click()

  await expect(dialog).toHaveCount(0)
  await expect(
    screen.getByRole('heading', { level: 1, name: channel })
  ).toBeVisible({ timeout: 30_000 })
})

test('the address of a channel in a message previews it and joins it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const channel = `Forum ${stamp}`
  await createPublicRoom(channel, { alias: `forum-${stamp}` })
  await createRoom(`Pointer ${stamp}`, `come to #forum-${stamp}:localhost.`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Pointer ${stamp}`)

  // The typed address is a link, opened in the app (D491)
  await screen.getByRole('link', { name: `#forum-${stamp}:localhost` }).click()

  // Its name and members from the directory, and the join
  const preview = screen.getByTestId('room-unavailable')
  await expect(preview.getByText(channel)).toBeVisible({ timeout: 30_000 })
  await expectNoAxeViolations(browser)
  await preview.getByRole('button', { name: /Join/ }).click()

  await expect(
    screen.getByRole('heading', { level: 1, name: channel })
  ).toBeVisible({ timeout: 30_000 })
  // The header names the preview already: joined once the preview is gone
  await expect(screen.getByTestId('room-unavailable')).toHaveCount(0, {
    timeout: 30_000
  })

  // Its info shares a link that opens it in Chat, not the bare #address (D517)
  await showRoomInfo({ screen })
  await expect(screen.getByTestId('share-link')).toHaveText(
    new RegExp(`^https?://[^/]+/rooms/%23forum-${stamp}%3Alocalhost$`)
  )
})

test('a matrix.to link names a room by its id and previews it at once', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const channel = `Unlisted ${stamp}`
  // Out of the directory: only the summary of the room (MSC3266) names it;
  // the servers of the link (via) reach a room of another server
  const roomId = await bobUnlistedRoom(channel, `Topic ${stamp}`)
  const link = `https://matrix.to/#/${encodeURIComponent(roomId)}?via=localhost`
  await createRoom(`Pointer ${stamp}`, `come to ${link}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Pointer ${stamp}`)

  await screen.getByRole('link', { name: link }).click()

  // Its name, topic and members before the sync settles, then the join
  const preview = screen.getByTestId('room-unavailable')
  await expect(preview.getByText(channel)).toBeVisible({ timeout: 10_000 })
  await expect(preview.getByText(`Topic ${stamp}`)).toBeVisible()
  await expectNoAxeViolations(browser)
  await preview.getByRole('button', { name: /Join/ }).click()

  // Joined: the history of the room, which its preview never shows
  await expect(screen.getByText(`Welcome to ${channel}`)).toBeVisible({
    timeout: 30_000
  })
})
