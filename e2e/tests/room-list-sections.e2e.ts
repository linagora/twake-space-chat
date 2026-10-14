import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { bobInvitesAlice, createRoom, createSpaceWithChannel } from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a section folds by its title, shows what is unread in it, stays folded, and a search opens it', async fixtures => {
  const { app, screen } = fixtures
  const room = `Folded ${String(Date.now())}`
  // Bob wrote in it: unread for alice
  await createRoom(room, 'Before the fold')
  await signIn(fixtures)
  const row = screen.getByTestId('room-row').filter({ hasText: room })
  await expect(row).toBeVisible({ timeout: 30_000 })

  // Filed in low priority, from its menu
  await screen.getByRole('button', { name: `Options of ${room}` }).click()
  await screen.getByTestId('toggle-low-priority').click()
  const title = screen
    .getByTestId('section-expander')
    .filter({ hasText: 'Low priority' })
  await expect(title).toHaveAttribute('aria-expanded', 'true', {
    timeout: 30_000
  })
  await expect(row).toBeVisible()

  // Folded: its rooms are gone, their unread count shows on the title (D37)
  await title.click()
  await expect(title).toHaveAttribute('aria-expanded', 'false')
  await expect(row).toHaveCount(0)
  await expect(title.getByTestId('section-unread')).toHaveAttribute(
    'aria-label',
    /unread message/
  )
  // The title folded, with its count, holds AA too
  await expectNoAxeViolations(fixtures.browser)

  // Kept on the device
  await app.open('/')
  await expect(title).toHaveAttribute('aria-expanded', 'false', {
    timeout: 30_000
  })
  await expect(row).toHaveCount(0)

  // A search opens it; cleared, it folds back
  const search = screen.getByTestId('room-list-search')
  await search.fill(room)
  await expect(row).toBeVisible()
  await expect(title).toHaveAttribute('aria-expanded', 'true')
  // The letters typed are marked in the name, even inside a word
  await search.fill(room.slice(0, 4))
  await expect(row.getByTestId('highlight')).toHaveText(['Fold'])
  await search.fill(room)
  await search.fill('')
  await expect(row).toHaveCount(0)

  // And it opens again; the room goes back where it was
  await title.click()
  await expect(row).toBeVisible()
  await screen.getByRole('button', { name: `Options of ${room}` }).click()
  await screen.getByTestId('toggle-low-priority').click()
  await expect(row).toBeVisible()
})

test('the invitations and the spaces fold too', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const invite = `Invited ${stamp}`
  const space = `Folded space ${stamp}`
  await bobInvitesAlice(invite)
  await createSpaceWithChannel(space, `Folded leaf ${stamp}`)
  await signIn(fixtures, 'alice', { sections: true })
  const inviteRow = screen.getByTestId('invite').filter({ hasText: invite })

  for (const [section, item] of [
    ['Invitations', inviteRow],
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

  // The invitation of this test goes, the list stays as it was
  await inviteRow.getByTestId('invite-decline').click()
  await expect(inviteRow).toHaveCount(0, { timeout: 30_000 })
})

test('the list shows every room most recent first, each space with its rooms, then by category', async fixtures => {
  const { app, screen } = fixtures
  const stamp = String(Date.now())
  const space = `Ordered space ${stamp}`
  const channel = `Ordered leaf ${stamp}`
  const room = `Ordered room ${stamp}`
  await createSpaceWithChannel(space, channel)
  // Written after: the most recent of the three
  await createRoom(room, 'Newest')
  await signIn(fixtures)
  const list = screen.getByTestId('room-list')
  const row = (name: string) =>
    screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row(room)).toBeVisible({ timeout: 30_000 })
  await expect(row(channel)).toBeVisible({ timeout: 30_000 })
  const isFirst = async (first: string, then: string): Promise<boolean> => {
    const text = (await list.textContent()) ?? ''
    return text.indexOf(first) < text.indexOf(then)
  }
  // The Figma list: no titles, the newest room first, the channel under
  // its space, without the badge of its kind
  await expect.poll(() => isFirst(room, space)).toBe(true)
  await expect.poll(() => isFirst(space, channel)).toBe(true)
  await expect(screen.getByRole('heading', { name: 'Spaces' })).toHaveCount(0)
  await expect(row(channel).getByTestId('room-kind-badge')).toHaveCount(0)

  // By kind under titles is a setting of the appearance
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('toggle-sections').click()
  await screen.getByTestId('nav-chat').click()
  await expect(screen.getByRole('heading', { name: 'Spaces' })).toBeVisible()
  await expect.poll(() => isFirst(channel, room)).toBe(true)

  // Kept on the device
  await app.open('/')
  await expect(screen.getByRole('heading', { name: 'Spaces' })).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await expect(screen.getByTestId('toggle-sections')).toBeChecked()
  await screen.getByTestId('toggle-sections').click()
  await screen.getByTestId('nav-chat').click()
  await expect(screen.getByRole('heading', { name: 'Spaces' })).toHaveCount(0)
  await expect.poll(() => isFirst(room, channel)).toBe(true)
})

test('a favourite space stays in the tree with its channel, and a favourite channel names its space', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const space = `Fav space ${stamp}`
  const channel = `Fav leaf ${stamp}`
  await createSpaceWithChannel(space, channel)
  await signIn(fixtures, 'alice', { sections: true })
  const row = (name: string) =>
    screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row(space)).toBeVisible({ timeout: 30_000 })

  // Both favourite: each is in Favourites and the space keeps its channel
  for (const name of [space, channel]) {
    await screen
      .getByRole('button', { name: `Options of ${name}` })
      .first()
      .click()
    await screen.getByTestId('toggle-favourite').click()
  }
  const spaces = screen
    .getByTestId('section-expander')
    .filter({ hasText: 'Spaces' })
  await expect(spaces).toBeVisible({ timeout: 30_000 })
  // Favourites, then the tree: the space and its channel appear twice
  await expect(row(space)).toHaveCount(2, { timeout: 30_000 })
  await expect(row(channel)).toHaveCount(2)
  // The favourite channel tells its space; the one in the tree does not
  await expect(row(channel).filter({ hasText: space })).toHaveCount(1)
})

test('the Favourites filter lists a favourite channel of a space once', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const space = `Fav home ${stamp}`
  const channel = `Fav only ${stamp}`
  await createSpaceWithChannel(space, channel)
  await signIn(fixtures)
  const row = (name: string) =>
    screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row(space)).toBeVisible({ timeout: 30_000 })

  await screen
    .getByRole('button', { name: `Options of ${channel}` })
    .first()
    .click()
  await screen.getByTestId('toggle-favourite').click()
  await expect(row(channel)).toHaveCount(2, { timeout: 30_000 })

  // Its space out of view, it is not listed a second time
  await screen.getByTestId('room-view-favourites').click()
  await expect(row(channel)).toHaveCount(1)
  await expect(row(channel)).toContainText(space)
})

test('the Broadcasts filter leaves the invitations out, their kind being unknown', async fixtures => {
  const { screen } = fixtures
  const invite = `Plain invite ${String(Date.now())}`
  await bobInvitesAlice(invite)
  await signIn(fixtures)
  const inviteRow = screen.getByTestId('invite').filter({ hasText: invite })
  await expect(inviteRow).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('room-view-broadcasts').click()
  await expect(inviteRow).toHaveCount(0)
  await expect(
    screen.getByTestId('section-expander').filter({ hasText: 'Invitations' })
  ).toHaveCount(0)

  await screen.getByTestId('room-view-all').click()
  await expect(inviteRow).toBeVisible()
  // The invitation of this test goes, the list stays as it was
  await inviteRow.getByTestId('invite-decline').click()
  await expect(inviteRow).toHaveCount(0, { timeout: 30_000 })
})
