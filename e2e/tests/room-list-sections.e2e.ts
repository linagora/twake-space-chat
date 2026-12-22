import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import {
  aliceFilesLowPriority,
  createRoom,
  createSpaceWithChannel,
  putInSpace
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a section folds by its title, shows what is unread in it, stays folded, and a search opens it', async ({
  app,
  browser,
  screen
}) => {
  const room = `Folded ${String(Date.now())}`
  await aliceFilesLowPriority(await createRoom(room, 'Before the fold'))
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: room })

  const title = screen
    .getByTestId('section-expander')
    .filter({ hasText: 'Low priority' })
  await expect(title).toHaveAttribute('aria-expanded', 'true', {
    timeout: 30_000
  })
  await expect(row).toBeVisible()

  await title.click()
  await expect(title).toHaveAttribute('aria-expanded', 'false')
  await expect(row).toHaveCount(0)
  await expect(title.getByTestId('section-unread')).toHaveAttribute(
    'aria-label',
    /unread message/
  )
  await expectNoAxeViolations(browser)

  await app.open('/')
  await expect(title).toHaveAttribute('aria-expanded', 'false', {
    timeout: 30_000
  })
  await expect(row).toHaveCount(0)

  const search = screen.getByTestId('room-list-search')
  await search.fill(room)
  await expect(row).toBeVisible()
  await expect(title).toHaveCount(0)
  await search.fill(room.slice(0, 4))
  await expect(row.getByTestId('highlight')).toHaveText(['Fold'])
  await search.fill(room)
  await search.fill('')
  await expect(row).toHaveCount(0)

  await title.click()
  await expect(row).toBeVisible()
})

test('the spaces fold too', async ({ app, browser, screen }) => {
  const stamp = String(Date.now())
  const space = `Folded space ${stamp}`
  await createSpaceWithChannel(space, `Folded leaf ${stamp}`)
  await signIn({ app, browser, screen }, 'alice', { sections: true })
  for (const [section, item] of [
    ['Spaces', screen.getByTestId('room-row').filter({ hasText: space })]
  ] as const) {
    const title = screen
      .getByTestId('section-expander')
      .filter({ hasText: section })
    await expect(item).toBeVisible({ timeout: 30_000 })
    await title.click()
    await expect(title).toHaveAttribute('aria-expanded', 'false')
    await expect(item).toHaveCount(0)
    await title.click()
    await expect(title).toHaveAttribute('aria-expanded', 'true')
    await expect(item).toBeVisible()
  }
})

test('the channels fold too, as the spaces and the direct messages', async ({
  app,
  browser,
  screen
}) => {
  const room = `Folded channel ${String(Date.now())}`
  await createRoom(room, 'Read before the fold')
  await signIn({ app, browser, screen }, 'alice', { sections: true })
  const row = screen.getByTestId('room-row').filter({ hasText: room })
  await row.click()
  const title = screen
    .getByTestId('section-expander')
    .filter({ hasText: 'Groups' })
  await expect(title).toHaveAttribute('aria-expanded', 'true', {
    timeout: 30_000
  })
  await title.click()
  await expect(title).toHaveAttribute('aria-expanded', 'false')
  await expect(row).toHaveCount(0)
  await title.click()
  await expect(row).toBeVisible()
})

test('a folded category counts its unread rooms, even those under New messages', async ({
  app,
  browser,
  screen
}) => {
  const room = `Counted ${String(Date.now())}`
  await createRoom(room, 'Unread in a folded category')
  await signIn({ app, browser, screen }, 'alice', { sections: true })
  const title = screen
    .getByTestId('section-expander')
    .filter({ hasText: 'Groups' })
  await expect(
    screen.getByTestId('room-row').filter({ hasText: room })
  ).toBeVisible({ timeout: 30_000 })
  if ((await title.getAttribute('aria-expanded')) === 'true')
    await title.click()
  await expect(title.getByTestId('section-unread')).toHaveAttribute(
    'aria-label',
    /unread message/
  )
  await title.click()
})

test('a folded space counts the unread of its rooms', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Counted space ${stamp}`
  const roomId = await createRoom(`Counted leaf ${stamp}`, 'Unread in a space')
  await putInSpace(space, roomId)
  await signIn({ app, browser, screen }, 'alice', { sections: true })
  const row = screen.getByTestId('room-row').filter({ hasText: space })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await screen
    .getByRole('button', { name: `Hide the rooms of ${space}` })
    .click()
  await expect(row.getByTestId('unread-badge')).toHaveAttribute(
    'aria-label',
    /^1 unread message$/
  )
})

test('« Mark as read » on a folded space reads its rooms', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Read space ${stamp}`
  const leaf = `Read leaf ${stamp}`
  await putInSpace(space, await createRoom(leaf, 'Unread in a space'))
  await signIn({ app, browser, screen }, 'alice', { sections: true })
  const row = screen.getByTestId('room-row').filter({ hasText: space })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await screen
    .getByRole('button', { name: `Hide the rooms of ${space}` })
    .click()
  await expect(row).toContainText('1 unread')

  await screen.getByRole('button', { name: `Options for ${space}` }).click()
  await screen.getByTestId('mark-read').click()

  await expect(row).not.toContainText('unread', { timeout: 30_000 })
  await screen
    .getByRole('button', { name: `Show the rooms of ${space}` })
    .click()
  await expect(
    screen
      .getByTestId('room-row')
      .filter({ hasText: leaf })
      .getByRole('img', { name: /unread message/ })
  ).toHaveCount(0)
})

test('a folded space shows its count right beside its chevron, and none once open', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Grouped space ${stamp}`
  const leaf = `Grouped leaf ${stamp}`
  const roomId = await createRoom(leaf, 'Unread beside the chevron')
  await putInSpace(space, roomId)
  await signIn({ app, browser, screen }, 'alice', { sections: true })
  const row = screen.getByTestId('room-row').filter({ hasText: space })
  await expect(row).toBeVisible({ timeout: 30_000 })
  const item = screen.getByRole('listitem').filter({ has: row }).last()
  await screen
    .getByRole('button', { name: `Hide the rooms of ${space}` })
    .click()

  const badge = item.getByRole('img', { name: '1 unread message' })
  await expect(badge).toBeVisible()
  const pill = await badge.boundingBox()
  const chevron = await screen
    .getByRole('button', { name: `Show the rooms of ${space}` })
    .boundingBox()
  if (!pill || !chevron)
    throw new Error('the badge or the chevron is not laid out')
  expect(pill.x + pill.width).toBeLessThanOrEqual(chevron.x + 1)
  expect(chevron.x - (pill.x + pill.width)).toBeLessThanOrEqual(8)
  expect(
    Math.abs(pill.y + pill.height / 2 - (chevron.y + chevron.height / 2))
  ).toBeLessThanOrEqual(2)

  await screen
    .getByRole('button', { name: `Show the rooms of ${space}` })
    .click()
  await expect(
    screen.getByRole('button', { name: `Hide the rooms of ${space}` })
  ).toBeVisible()
  const leafRow = screen.getByTestId('room-row').filter({ hasText: leaf })
  await expect(
    leafRow.getByRole('img', { name: '1 unread message' })
  ).toBeVisible()
  await expect(item.getByRole('img', { name: /unread/ })).toHaveCount(0)
})

test('a category shows its first rooms, whole, « Show more » shows the rest, and the open room stays shown', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomIds: string[] = []
  for (const letter of ['A', 'B', 'C', 'D', 'E', 'F']) {
    const roomId = await createRoom(`Capped ${letter} ${stamp}`, 'Filed low')
    await aliceFilesLowPriority(roomId)
    roomIds.push(roomId)
  }
  await signIn({ app, browser, screen }, 'alice', { sections: true })
  const lowPriority = screen
    .getByTestId('section-expander')
    .filter({ hasText: 'Low priority' })
  await expect(lowPriority).toBeVisible({ timeout: 30_000 })
  const rows = screen.getByTestId('room-row').filter({ hasText: stamp })
  const toggle = screen.getByTestId('capped-list-toggle').last()
  await expect(toggle).toHaveText('Show more')
  await expect(rows).toHaveCount(5)

  await toggle.click()
  await expect(toggle).toHaveText('Show less')
  await expect(rows).toHaveCount(6)

  await toggle.click()
  await expect(rows).toHaveCount(5)

  await app.open(`/rooms/${encodeURIComponent(roomIds[0] ?? '')}`)
  await expect(rows).toHaveCount(6, { timeout: 30_000 })
})

test('the list shows every room most recent first, each space with its rooms, then by category', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Ordered space ${stamp}`
  const channel = `Ordered leaf ${stamp}`
  const room = `Ordered room ${stamp}`
  await createSpaceWithChannel(space, channel)
  await createRoom(room, 'Newest')
  await signIn({ app, browser, screen })
  const row = (name: string) =>
    screen.getByTestId('room-row').filter({ hasText: name }).first()
  await expect(row(room)).toBeVisible({ timeout: 30_000 })
  await expect(row(channel)).toBeVisible({ timeout: 30_000 })
  const top = async (name: string): Promise<number> => {
    const target =
      name === 'New messages'
        ? screen.getByRole('heading', { name })
        : row(name)
    return (await target.boundingBox())?.y ?? Number.NaN
  }
  const isFirst = async (first: string, then: string): Promise<boolean> =>
    (await top(first)) < (await top(then))
  await expect.poll(() => isFirst(room, space)).toBe(true)
  await expect.poll(() => isFirst(space, channel)).toBe(true)
  await expect(screen.getByRole('heading', { name: 'Spaces' })).toHaveCount(0)
  await expect(row(channel).getByTestId('room-kind-badge')).toHaveCount(1)

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('order-sections').click()
  await screen.getByTestId('nav-chat').click()
  await expect(screen.getByRole('heading', { name: 'Spaces' })).toBeVisible()
  await expect(
    screen.getByRole('heading', { name: 'New messages' })
  ).toBeVisible()
  await expect.poll(() => isFirst('New messages', room)).toBe(true)
  await expect.poll(() => isFirst(room, space)).toBe(true)

  await app.open('/')
  await expect(screen.getByRole('heading', { name: 'Spaces' })).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await expect(screen.getByTestId('order-sections')).toBeChecked()
  await screen.getByTestId('order-recent').click()
  await screen.getByTestId('nav-chat').click()
  await expect(screen.getByRole('heading', { name: 'Spaces' })).toHaveCount(0)
  await expect.poll(() => isFirst(room, channel)).toBe(true)
})

test('a favourite space shows once with its channel, and a favourite channel names its space', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Fav space ${stamp}`
  const channel = `Fav leaf ${stamp}`
  await createSpaceWithChannel(space, channel)
  await signIn({ app, browser, screen }, 'alice', { sections: true })
  const row = (name: string) =>
    screen.getByTestId('room-row').filter({
      has: screen.getByTestId('room-name').getByText(name, { exact: true })
    })
  await expect(row(space)).toBeVisible({ timeout: 30_000 })

  for (const name of [space, channel]) {
    await screen
      .getByRole('button', { name: `Options for ${name}` })
      .first()
      .click()
    await screen.getByTestId('toggle-favourite').click()
  }
  await expect(row(space)).toHaveCount(1, { timeout: 30_000 })
  await expect(row(channel)).toHaveCount(2)
  await expect(row(channel).filter({ hasText: space })).toHaveCount(1)
})

test('the Favourites filter lists a favourite channel of a space once', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Fav home ${stamp}`
  const channel = `Fav only ${stamp}`
  await createSpaceWithChannel(space, channel)
  await signIn({ app, browser, screen })
  const row = (name: string) =>
    screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row(space)).toBeVisible({ timeout: 30_000 })

  await screen
    .getByRole('button', { name: `Options for ${channel}` })
    .first()
    .click()
  await screen.getByTestId('toggle-favourite').click()
  await expect(row(channel)).toHaveCount(2, { timeout: 30_000 })

  await screen.getByTestId('room-view-favourites').click()
  await expect(row(channel)).toHaveCount(1)
  await expect(row(channel)).toContainText(space)
})

test('an unread channel of a space shows in New messages until read, and under its space too', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `New home ${stamp}`
  const channel = `New leaf ${stamp}`
  await putInSpace(space, await createRoom(channel, 'Unread in a space'))
  await signIn({ app, browser, screen }, 'alice', { sections: true })
  const row = screen.getByTestId('room-row').filter({ hasText: channel })
  const top = async (target: {
    boundingBox: () => Promise<{ y: number } | null>
  }): Promise<number> => (await target.boundingBox())?.y ?? Number.NaN
  const newMessages = screen.getByRole('heading', { name: 'New messages' })
  const spaces = screen.getByRole('heading', { name: 'Spaces' })

  await expect(row).toHaveCount(2, { timeout: 30_000 })
  await expect.poll(() => top(newMessages)).toBeLessThan(await top(row.first()))
  await expect.poll(() => top(row.first())).toBeLessThan(await top(spaces))
  await expect.poll(() => top(spaces)).toBeLessThan(await top(row.last()))

  await row.first().click()
  await expect(row).toHaveCount(1, { timeout: 30_000 })
  await expect.poll(() => top(spaces)).toBeLessThan(await top(row))
})

test('the Broadcasts and Unread filters never list a space, even the open one', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Chip space ${stamp}`
  await createSpaceWithChannel(space, `Chip leaf ${stamp}`)
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: space })
  await expect(row.first()).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('room-view-broadcasts').click()
  await expect(row).toHaveCount(0)
  await screen.getByTestId('room-view-all').click()
  await row.first().click()
  await screen.getByTestId('room-view-unread').click()
  await expect(row).toHaveCount(0)
})
