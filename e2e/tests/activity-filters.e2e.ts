// The chips of the activity view (DECISION.md D185): Mentions keeps the
// mentions, Unread the unread rooms; « Mark all read » empties Unread; the
// search keeps what names it.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { bobMentionsAlice, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the chips filter the activity, and Mark all read empties Unread', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Filters ${stamp}`
  const roomId = await createRoom(name, `Hello ${stamp}`)
  await bobMentionsAlice(roomId, `alice, look ${stamp}`)
  await signIn({ app, browser, screen })

  await screen.getByTestId('nav-activity').click()
  const mention = screen
    .getByTestId('activity-mention')
    .filter({ hasText: stamp })
  const unread = screen.getByTestId('inbox-room').filter({ hasText: name })
  // All merges both
  await expect(mention).toBeVisible({ timeout: 30_000 })
  await expect(unread).toBeVisible()
  // Drawn as the mockup: a 48 px avatar, 4 px above and under it
  expect((await mention.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(56)

  // Figma 18798-2695: the author in the primary text colour, what follows
  // (action, room, quote) in the secondary one
  const colors = await browser.evaluate(roomName => {
    const row = document.querySelector('[data-testid="activity-mention"]')
    const color = (el: Element | null | undefined): string | null =>
      el ? getComputedStyle(el).color : null
    const spans = [...(row?.querySelectorAll('span') ?? [])]
    return {
      heading: color(document.querySelector('section h2')),
      actor: color(spans[0]),
      room: color(spans.find(each => each.textContent === roomName))
    }
  }, name)
  expect(colors.room).not.toBe(colors.actor)
  expect(colors.heading).toBe(colors.room)

  // The search keeps what names it, and says when nothing does
  const search = screen.getByTestId('activity-search')
  await search.fill(`nothing like ${stamp}`)
  await expect(mention).toHaveCount(0)
  await expect(screen.getByTestId('activity-empty')).toContainText(
    'No results found'
  )
  await search.fill(`look ${stamp}`)
  await expect(mention).toBeVisible()
  await expect(unread).toBeVisible()
  await search.fill('')

  await screen.getByTestId('activity-filter-mentions').click()
  await expect(mention).toBeVisible()
  await expect(unread).toHaveCount(0)

  await screen.getByTestId('activity-filter-unread').click()
  await expect(unread).toBeVisible()
  await expect(mention).toHaveCount(0)

  await screen.getByTestId('inbox-mark-all-read').click()
  await expect(screen.getByTestId('inbox-room')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(screen.getByTestId('activity-empty')).toBeVisible()
})

test('the Activity counts the mentions, and its arrow goes back to the list', async ({
  app,
  browser,
  screen
}) => {
  const stamp = Date.now().toString(36)
  const roomId = await createRoom(`Way back ${stamp}`, `Hello ${stamp}`)
  await bobMentionsAlice(roomId, `alice, look ${stamp}`)
  await signIn({ app, browser, screen })

  await screen.getByTestId('nav-activity').click()
  await expect(screen.getByTestId('activity-count')).toBeVisible({
    timeout: 30_000
  })

  await screen.getByTestId('back-to-list').click()
  await expect(screen.getByTestId('room-list')).toBeVisible()
  await expect(screen.getByTestId('activity')).toHaveCount(0)
})
