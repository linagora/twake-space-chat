// The pane of a conversation, as a user sees it: the header (name, members,
// search, « … »), the card of a new chat, and the composer, or the disabled
// one where the user only reads. Pinned before the pane is split into
// smaller parts, which must change nothing on screen.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import {
  aliceInvitesBob,
  bobBroadcastAliceJoined,
  bobSays,
  createEmptyRoom,
  createRoom,
  createRoomWithOldMessage
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a channel has its name, its members, the search and the « … » over the conversation, and a composer', async ({
  app,
  browser,
  screen
}) => {
  const name = `Pane header ${String(Date.now())}`
  await createRoom(name, 'Morning all')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await expect(screen.getByRole('heading', { level: 1, name })).toBeVisible({
    timeout: 30_000
  })
  await expect(
    screen
      .getByTestId('pane-header')
      .filter({ hasText: name })
      .getByTestId('pane-subtitle')
  ).toHaveText(/\d+ members?/)
  await expect(screen.getByTestId('header-search')).toBeVisible()
  await expect(screen.getByTestId('header-more')).toBeVisible()
  await expect(screen.getByTestId('timeline')).toContainText('Morning all')
  await expect(screen.getByTestId('composer-input')).toBeEnabled()
  await expect(screen.getByTestId('cannot-post')).toHaveCount(0)
})

test('a new chat greets with what it offers, over the composer', async ({
  app,
  browser,
  screen
}) => {
  const name = `Pane empty ${String(Date.now())}`
  await createEmptyRoom(name)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const card = screen.getByTestId('empty-conversation')
  await expect(card).toContainText('Congratulations on your new chat!', {
    timeout: 30_000
  })
  await expect(card).toContainText('Persistent chat history')
  await expect(screen.getByTestId('composer-input')).toBeEnabled()
})

test('a broadcast the user only reads keeps a disabled composer that says why', async ({
  app,
  browser,
  screen
}) => {
  const name = `Pane readonly ${String(Date.now())}`
  await bobBroadcastAliceJoined(name)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await expect(screen.getByTestId('timeline')).toContainText(
    'Announcements only',
    { timeout: 30_000 }
  )
  const input = screen.getByTestId('cannot-post').getByTestId('composer-input')
  await expect(input).toHaveAttribute('aria-placeholder', /Only moderators/)
  await expect(input).toBeDisabled()
})

test('a long chat loads its earlier messages from the head of the timeline', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Pane history ${stamp}`
  const first = `First of all ${stamp}`
  // More than a page after the first message: it is not read at once
  await createRoomWithOldMessage(name, first, 80)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const timeline = screen.getByTestId('timeline')
  await expect(timeline).toContainText('filler 79', { timeout: 30_000 })
  await expect(timeline).not.toContainText(first)
  const older = screen.getByRole('button', { name: 'Load earlier messages' })
  // A page at a time, until the first message is there
  for (let page = 0; page < 5; page += 1) {
    if ((await screen.getByText(first).count()) > 0) break
    const before = await screen.getByTestId('message').count()
    await older.click()
    await expect
      .poll(() => screen.getByTestId('message').count(), { timeout: 30_000 })
      .toBeGreaterThan(before)
  }
  await expect(
    screen.getByTestId('message').filter({ hasText: first })
  ).toBeVisible()
  // The history is all read: nothing older to load
  await expect(older).toHaveCount(0)
})

test('on a phone, the name keeps the header and the search goes in the « … » of the room (D473)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Pane phone ${String(Date.now())}`
  await browser.setViewport({ width: 360, height: 700 })
  await createRoom(name, 'Morning from a phone')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await expect(screen.getByTestId('timeline')).toContainText(
    'Morning from a phone',
    { timeout: 30_000 }
  )
  await expect(screen.getByRole('heading', { level: 1, name })).toBeVisible()
  await expect(screen.getByTestId('header-search')).toBeHidden()
  await screen.getByTestId('header-more').click()
  await expect(screen.getByTestId('menu-search')).toBeVisible()
  await expect(screen.getByTestId('menu-search')).toContainText('Search')
})

test('a chat that opened empty says the first message of someone else to a screen reader (D595)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Pane first word ${stamp}`
  const roomId = await createEmptyRoom(name)
  await aliceInvitesBob(roomId)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  // The room is read, and empty
  await expect(screen.getByTestId('empty-conversation')).toBeVisible({
    timeout: 30_000
  })
  // The history of the room is not said as it opens
  await expect(screen.getByTestId('timeline').getByRole('status')).toHaveText(
    ''
  )

  await bobSays(roomId, `Hello there ${stamp}`)

  await expect(screen.getByTestId('timeline')).toContainText(
    `Hello there ${stamp}`,
    { timeout: 30_000 }
  )
  await expect(
    screen.getByRole('status').filter({ hasText: `Hello there ${stamp}` })
  ).toHaveText(new RegExp(`^bob: Hello there ${stamp}$`, 'i'))
})

test('coming back to the room keeps the position of the message a link led to, the link gone from the address, its highlight fading by itself (D595, D693)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Pane linked ${stamp}`
  const roomId = await createRoom(name, `Start ${stamp}`)
  const eventId = await bobSays(roomId, `the linked one ${stamp}`)
  for (let index = 0; index < 25; index += 1) {
    await bobSays(roomId, `after ${stamp} ${String(index)}`)
  }
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await app.open(
    `/rooms/${encodeURIComponent(roomId)}?event=${encodeURIComponent(eventId)}`
  )
  const linked = screen
    .getByTestId('message')
    .filter({ hasText: `the linked one ${stamp}` })
  const latest = screen
    .getByTestId('message')
    .filter({ hasText: `after ${stamp} 24` })
  // Right after the jump: highlighted
  await expect(linked).toHaveAttribute('data-highlighted', 'true', {
    timeout: 30_000
  })

  // The room again from the list: the link leaves the address and the
  // position is kept, the linked message on screen, the latest further down
  await openRoom({ screen }, name)
  await expect(browser).not.toHaveURL(/\?event=/)
  await expect(linked).toBeVisible()
  await expect(latest).toHaveCount(0)

  // About 2 s after the jump, with no press, the highlight is gone (D693)
  await expect(linked).not.toHaveAttribute('data-highlighted', 'true', {
    timeout: 10_000
  })
  await expect(linked).toBeVisible()
})
