import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import {
  aliceDirectRoomWithStranger,
  bobReadsAll,
  createDirectRoom,
  createRoom
} from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user picks a person, sees what they typed in bold, and starts the conversation on « Create »', async fixtures => {
  const { screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // The page of a person to pick stays at its address; the Create page
  // lists the contacts instead (D187)
  await fixtures.app.open('/new/direct')
  await expect(screen.getByTestId('create-submit')).toBeDisabled()
  // The contacts are listed before anything is typed
  await expect(screen.getByTestId('create-person-option').first()).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('create-person-search').fill('bo')
  const bob = screen
    .getByTestId('create-person-option')
    .filter({ hasText: 'bob' })
  await expect(bob.first()).toBeVisible({ timeout: 30_000 })
  // The letters typed show in bold in each result
  await expect(bob.first().getByTestId('highlight').first()).toHaveText(/^bo$/i)
  await bob.first().click()

  // Picking is not creating: the page waits for « Create »
  await expect(bob.first()).toHaveAttribute('aria-checked', 'true')
  await expect(screen.getByTestId('create-submit')).toBeEnabled()
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByTestId('create-person-search')).toHaveCount(0)
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
  // A direct conversation has no badge on the avatar: it is the person
  await expect
    .poll(() =>
      fixtures.browser.evaluate(() => {
        const row = document.querySelector(
          '[data-testid="room-row"][aria-current="page"]'
        )
        return row
          ? row.querySelector('[data-testid="room-kind-badge"]') === null
          : null
      })
    )
    .toBe(true)
})

test('starting a conversation with someone twice opens the same room', async fixtures => {
  const { screen, browser } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  const startWithBob = async () => {
    await screen.getByTestId('create-room').click()
    await screen.getByTestId('create-search').fill('bo')
    const bob = screen.getByTestId('create-contact').filter({ hasText: 'bob' })
    await expect(bob.first()).toBeVisible({ timeout: 30_000 })
    await bob.first().click()
    await expect(screen.getByTestId('create-hub')).toHaveCount(0)
    await expect(screen.getByTestId('composer-input')).toBeVisible({
      timeout: 30_000
    })
  }

  await startWithBob()
  const rooms = screen.getByTestId('room-row')
  await expect(rooms.first()).toBeVisible()
  const count = await rooms.count()
  const url = await browser.url()

  await startWithBob()
  expect(await browser.url()).toBe(url)
  await expect(rooms).toHaveCount(count)
})

test('a direct message is deleted, not left, from its row only, never from its info or header (D225, workshop 2.4)', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createDirectRoom(`Delete me ${stamp}`)
  await signIn(fixtures)
  const row = screen.getByTestId('room-row').filter({ hasText: stamp })
  await row.click({ timeout: 30_000 })
  await showRoomInfo(fixtures)

  // Beside the conversation, no « Message »; neither « Delete chat » nor « Leave »
  await expect(
    screen.getByTestId('info-panel').getByTestId('profile-video')
  ).toBeVisible()
  await expect(
    screen.getByTestId('info-panel').getByTestId('profile-message')
  ).toHaveCount(0)
  await expect(screen.getByTestId('leave-room')).toHaveCount(0)
  await expect(screen.getByTestId('delete-chat')).toHaveCount(0)
  await screen.getByTestId('header-more').click()
  await expect(screen.getByTestId('menu-delete-chat')).toHaveCount(0)
  await fixtures.browser.keyboard.press('Escape')

  // The menu of its row says the same
  await row.hover()
  await screen
    .getByRole('listitem')
    .filter({ hasText: stamp })
    .getByTestId('room-row-menu')
    .click()
  await expect(screen.getByTestId('row-delete-chat')).toHaveText('Delete chat')
  await expect(screen.getByTestId('row-leave-room')).toHaveCount(0)
  await fixtures.browser.keyboard.press('Escape')
})

test('a direct room shows no name or avatar above the other person, a group still does', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createDirectRoom(`One to one ${stamp}`)
  const group = `Group ${stamp}`
  await createRoom(group, `Group words ${stamp}`)
  await signIn(fixtures)
  await screen
    .getByTestId('room-row')
    .filter({ hasText: `One to one ${stamp}` })
    .click({ timeout: 30_000 })
  const message = screen
    .getByTestId('message')
    .filter({ hasText: `One to one ${stamp}` })
  await expect(message).toBeVisible({ timeout: 30_000 })
  await expect(message.getByTestId('message-author')).toHaveCount(0)

  await openRoom(fixtures, group)
  const groupMessage = screen
    .getByTestId('message')
    .filter({ hasText: `Group words ${stamp}` })
  await expect(groupMessage).toBeVisible({ timeout: 30_000 })
  await expect(groupMessage.getByTestId('message-author').first()).toBeVisible()
})

test('a deleted direct chat reopens as a direct chat, with its person menu (#753)', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createDirectRoom(`Reopen me ${stamp}`)
  await signIn(fixtures)
  const row = screen.getByTestId('room-row').filter({ hasText: stamp })
  await row.click({ timeout: 30_000 })
  await expect(screen.getByTestId('composer-input')).toBeVisible()
  const url = await fixtures.browser.url()

  await row.hover()
  await screen
    .getByRole('listitem')
    .filter({ hasText: stamp })
    .getByTestId('room-row-menu')
    .click()
  await screen.getByTestId('row-delete-chat').click()
  await screen.getByTestId('confirm').click()
  await expect(row).toHaveCount(0, { timeout: 30_000 })

  // Out of the list, the room still opens as a conversation with a person
  await fixtures.app.open(new URL(url).pathname)
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('header-more').click()
  await expect(screen.getByTestId('menu-block')).toBeVisible()
})

test('a direct room has no « Seen » row in the message menu, only the avatar of the reader (D501)', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const roomId = await createDirectRoom(`Seen one to one ${stamp}`)
  await signIn(fixtures)
  await screen
    .getByTestId('room-row')
    .filter({ hasText: `Seen one to one ${stamp}` })
    .click({ timeout: 30_000 })
  const composer = screen.getByTestId('composer-input')
  await composer.fill(`Read me ${stamp}`)
  await browser.keyboard.press('Enter')
  const mine = screen
    .getByTestId('message')
    .filter({ hasText: `Read me ${stamp}` })
  await expect(mine).toBeVisible({ timeout: 30_000 })

  await bobReadsAll(roomId)
  await expect(mine.getByTestId('seen-by')).toBeVisible({ timeout: 30_000 })
  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await expect(screen.getByTestId('message-copy-link')).toBeVisible()
  await expect(screen.getByTestId('message-seen')).toHaveCount(0)
  await browser.keyboard.press('Escape')
})

test('a new direct chat shows its room lines, and its empty card under them, never over them', async fixtures => {
  const { screen, app, browser } = fixtures
  // « Alice created the conversation », « … joined »: no message yet
  const { roomId } = await aliceDirectRoomWithStranger()
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await expect(screen.getByTestId('empty-conversation')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('room-line').first()).toBeVisible()

  const layout = await browser.evaluate(() => {
    const card = document.querySelector('[data-testid="empty-conversation"]')
    const lines = Array.from(
      document.querySelectorAll('[data-testid="room-line"]')
    )
    if (!card || lines.length === 0) return null
    const box = card.getBoundingClientRect()
    return {
      // Read first, the card after them
      isAfterLines: lines.every(
        line =>
          (line.compareDocumentPosition(card) &
            Node.DOCUMENT_POSITION_FOLLOWING) !==
          0
      ),
      overlapsLine: lines.some(line => {
        const rect = line.getBoundingClientRect()
        return (
          rect.bottom > box.top &&
          rect.top < box.bottom &&
          rect.right > box.left &&
          rect.left < box.right
        )
      })
    }
  })
  expect(layout).toEqual({ isAfterLines: true, overlapsLine: false })
})
