import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import {
  bobMentionsAlice,
  bobReadsLastContent,
  createRoom,
  inviteAs,
  joinAs,
  login,
  registerStranger
} from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the owner of a room notifies everyone with « @room »', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`Room mention ${stamp}`, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, `Room mention ${stamp}`)

  const input = screen.getByTestId('composer-input')
  // A bare « @ » offers it last, as Slack does: Enter still takes a person
  await input.fill('@')
  await expect(screen.getByTestId('mention-suggestion').last()).toContainText(
    '@room'
  )
  await expect(
    screen.getByTestId('mention-suggestion').first()
  ).not.toContainText('@room')
  await input.press('Enter')
  await expect(input).not.toContainText('@room')
  // « @all » finds it, as in other apps
  await input.fill('@all')
  await expect(screen.getByTestId('mention-suggestion').first()).toContainText(
    '@room'
  )
  await input.press('Enter')
  await expect(input).toHaveText('@room ')
  await input.pressSequentially(`meeting ${stamp}`)
  await input.press('Enter')

  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 30_000 })
    .toMatchObject({
      body: `@room meeting ${stamp}`,
      'm.mentions': { room: true }
    })
  // « @room » is a pill in the bubble, not a link
  const sent = screen.getByTestId('message').filter({ hasText: stamp })
  await expect(sent.getByText('@room', { exact: true })).toBeVisible()
  await expect(sent.getByRole('link', { name: '@room' })).toHaveCount(0)
})

test('a person picked after « @ » shows marked in the field, and Backspace erases the name whole', async fixtures => {
  // Report of 2026-11-09: the name looked like plain text while written,
  // a link once sent
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Mention mark ${stamp}`, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, `Mention mark ${stamp}`)
  const input = screen.getByTestId('composer-input')
  const marks = (): Promise<string[]> =>
    browser.evaluate(() =>
      [
        ...document.querySelectorAll(
          '[data-testid="composer-input"] [data-mention]'
        )
      ].map(mark => mark.textContent ?? '')
    )

  await input.fill('@bo')
  await expect(screen.getByTestId('mention-suggestion')).toContainText('bob')
  await input.press('Enter')
  await expect(input).toHaveText('bob ')
  await expect.poll(marks).toEqual(['bob'])

  // The space after the name, then the whole name at once
  await input.press('Backspace')
  await expect(input).toHaveText('bob')
  await input.press('Backspace')
  await expect(input).toHaveText('')
  await expect.poll(marks).toEqual([])
})

test('a mention stays a mention after an edit and in a draft', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Mention edit ${stamp}`, 'Hello')
  await createRoom(`Mention other ${stamp}`, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, `Mention edit ${stamp}`)
  const input = screen.getByTestId('composer-input')

  // Picked, then the room is left and reopened: still a mention at send
  await input.fill('@bo')
  await input.press('Enter')
  await openRoom(fixtures, `Mention other ${stamp}`)
  await openRoom(fixtures, `Mention edit ${stamp}`)
  await input.pressSequentially(`can you check ${stamp}`)
  await screen.getByTestId('composer-send').click()
  const sent = screen.getByTestId('message').filter({ hasText: stamp })
  const pill = sent.getByRole('link', { name: 'bob' }).first()
  await expect(pill).toHaveAttribute(
    'href',
    'https://matrix.to/#/%40bob%3Alocalhost'
  )

  // Corrected: the name is still a link
  await sent.getByTestId('message-hover').hover()
  await sent.getByTestId('message-more').click()
  await screen.getByTestId('message-edit').click()
  await input.pressSequentially(' please')
  await screen.getByTestId('composer-send').click()
  await expect(sent).toContainText('(edited)')
  await expect(sent.getByRole('link', { name: 'bob' }).first()).toHaveAttribute(
    'href',
    'https://matrix.to/#/%40bob%3Alocalhost'
  )
})

test('a room where the user is named shows « @ » alone on its row, without its count', async fixtures => {
  // Clément, 2026-11-06: « si on est tag je veux juste @ »
  const { screen } = fixtures
  const name = `Mention badge ${String(Date.now())}`
  // bob writes twice, naming alice the second time: two unread, one mention
  const roomId = await createRoom(name, 'Hello')
  await bobMentionsAlice(roomId, 'alice, can you look?')
  await signIn(fixtures)

  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('unread-badge')).toHaveText('@', {
    timeout: 30_000
  })
})

test('the person highlighted by the arrows after « @ » stays in view', async fixtures => {
  // Report of 2026-11-06: ↑ / ↓ moved the highlight out of sight, the list
  // did not follow
  const { screen, browser } = fixtures
  const name = `Mention scroll ${String(Date.now())}`
  const roomId = await createRoom(name, 'Hello')
  // bob and five more people: as many as the list offers, and « @room »
  const alice = await login('alice')
  for (let index = 0; index < 5; index += 1) {
    const { strangerId, stranger } = await registerStranger(
      `scroll${String(index)}_`
    )
    await inviteAs(alice, roomId, strangerId)
    await joinAs(stranger, roomId)
  }
  // A short window: the list is taller than the room above the field
  await browser.setViewport({ width: 1280, height: 480 })
  await signIn(fixtures)
  await openRoom(fixtures, name)

  const input = screen.getByTestId('composer-input')
  await input.fill('@')
  const options = screen.getByTestId('mention-suggestion')
  await expect(options).toHaveCount(7, { timeout: 30_000 })
  // Seven rows do not fit in this window: the list scrolls in its own box,
  // without which the arrows below would prove nothing
  const listScrolls = await browser.evaluate(() => {
    const list = document.querySelector('[data-testid="mention-suggestions"]')
    return list ? list.scrollHeight > list.clientHeight : false
  })
  expect(listScrolls).toBe(true)

  // Seen = inside the box of the list, inside the window, and the row is
  // what the eye meets at its centre (nothing clips or covers it)
  const highlightedInView = (): Promise<boolean> =>
    browser.evaluate(() => {
      const list = document.querySelector('[data-testid="mention-suggestions"]')
      const option = list?.querySelector('[aria-selected="true"]')
      if (!list || !option) return false
      const box = option.getBoundingClientRect()
      const frame = list.getBoundingClientRect()
      const inList = box.top >= frame.top - 1 && box.bottom <= frame.bottom + 1
      const inWindow = box.top >= 0 && box.bottom <= window.innerHeight
      const hit = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2
      )
      return inList && inWindow && hit !== null && option.contains(hit)
    })

  // ↑ goes round to « @room », the last, then up to the first person
  for (let step = 1; step <= 7; step += 1) {
    await input.press('ArrowUp')
    await expect(options.nth((7 - step) % 7)).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await expect.poll(highlightedInView).toBe(true)
  }
  // ↓ from the first goes back down the list, still in view
  for (let step = 1; step <= 6; step += 1) {
    await input.press('ArrowDown')
    await expect(options.nth(step)).toHaveAttribute('aria-selected', 'true')
    await expect.poll(highlightedInView).toBe(true)
  }
})
