import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import {
  addChannelToSpace,
  aliceFilesLowPriority,
  aliceKnockRoom,
  createPublicRoom,
  createRoom,
  createSpaceWithChannel,
  membershipOf,
  publicRoomNames
} from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user files a room among the favourites, then low priority', async ({
  app,
  browser,
  screen
}) => {
  const name = `Fav ${String(Date.now())}`
  const roomId = await createRoom(name, 'hello favourite')
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row).toBeVisible({ timeout: 30_000 })

  await row.hover()
  await screen.getByRole('button', { name: `Options for ${name}` }).click()
  await screen.getByTestId('toggle-favourite').click()

  // The Favourites filter shows it, pinned at the head of the list
  await screen.getByTestId('room-view-favourites').click()
  await expect(row).toBeVisible()
  await expect(row.getByTestId('room-pinned')).toBeVisible()

  // Low priority takes it out of the favourites, to the bottom of the list
  await aliceFilesLowPriority(roomId)
  await expect(row).toHaveCount(0, { timeout: 30_000 })
  await screen.getByTestId('room-view-all').click()
  await expect
    .poll(async () => {
      const text = (await screen.getByTestId('room-list').textContent()) ?? ''
      return text.indexOf(name) > text.lastIndexOf('Low priority')
    })
    .toBe(true)
})

test('a user leaves an open room from the options of its row, after confirming', async ({
  app,
  browser,
  screen
}) => {
  const name = `Leave ${String(Date.now())}`
  await createRoom(name, 'hello leave')
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('timeline')).toBeVisible({ timeout: 30_000 })

  await row.hover()
  await screen.getByRole('button', { name: `Options for ${name}` }).click()
  await screen.getByTestId('row-leave-room').click()
  await screen.getByTestId('confirm').click()

  await expect(row).toHaveCount(0, { timeout: 30_000 })
  await expect(screen.getByTestId('timeline')).toHaveCount(0)
})

test('the header of a conversation has no star: the options of its row do', async ({
  app,
  browser,
  screen
}) => {
  const name = `Star ${String(Date.now())}`
  await createRoom(name, 'hello star')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('timeline')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('header-favourite')).toHaveCount(0)

  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await row.hover()
  await screen.getByRole('button', { name: `Options for ${name}` }).click()
  await screen.getByTestId('toggle-favourite').click()
  await screen.getByTestId('room-view-favourites').click()
  await expect(row).toBeVisible()
})

test('the Unread filter does not keep the open room once it is read (D666)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const read = `Read ${stamp}`
  const waiting = `Waiting ${stamp}`
  await createRoom(read, 'already read')
  await createRoom(waiting, 'still waiting')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, read)
  await expect(screen.getByTestId('timeline')).toContainText('already read')

  await screen.getByTestId('room-view-unread').click()
  // The open room is read: it is not in the filter, whether open or not
  await expect(
    screen.getByTestId('room-row').filter({ hasText: waiting })
  ).toBeVisible()
  await expect(
    screen.getByTestId('room-row').filter({ hasText: read })
  ).toHaveCount(0)
})

test('the Unread filter chosen at / stays chosen when a room is opened from it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const read = `Opened ${stamp}`
  const waiting = `Kept ${stamp}`
  await createRoom(read, 'to be read')
  await createRoom(waiting, 'still waiting')
  await signIn({ app, browser, screen })

  // At /, no room open: the list of this route is drawn again by the next one
  const unread = screen.getByTestId('room-view-unread')
  await unread.click()
  await expect(unread).toHaveAttribute('aria-pressed', 'true')
  await openRoom({ screen }, read)
  await expect(screen.getByTestId('timeline')).toContainText('to be read')

  await expect(screen.getByTestId('room-view-unread')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await expect(
    screen.getByTestId('room-row').filter({ hasText: waiting })
  ).toBeVisible()
  await expect(
    screen.getByTestId('room-row').filter({ hasText: read })
  ).toHaveCount(0)
})

test('a user keeps a draft per conversation and sees it in the list', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const first = `Draft ${stamp}`
  const second = `Other ${stamp}`
  await createRoom(first, 'write back')
  await createRoom(second, 'elsewhere')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, first)
  await screen.getByTestId('composer-input').fill('half written')

  await openRoom({ screen }, second)
  const row = screen.getByTestId('room-row').filter({ hasText: first })
  await expect(row).toContainText('Draft: half written')
  // Clément, 2026-11-28: the label in the red of errors, weight 500, the text
  // after it upright and grey, apart from the label
  const drawn = await browser.evaluate(roomName => {
    const rowOf = [
      ...document.querySelectorAll('[data-testid="room-row"]')
    ].find(each => each.textContent.includes(roomName))
    const leaves = [...(rowOf?.querySelectorAll('*') ?? [])]
    const own = (text: string): Element | undefined =>
      leaves.find(each => each.textContent.trim() === text)
    const styleOf = (element: Element | undefined) => {
      if (!element) return null
      const style = getComputedStyle(element)
      return {
        color: style.color,
        fontStyle: style.fontStyle,
        fontWeight: style.fontWeight
      }
    }
    return { label: styleOf(own('Draft:')), text: styleOf(own('half written')) }
  }, first)
  expect(drawn.label).not.toBeNull()
  expect(drawn.text).not.toBeNull()
  expect(drawn.label?.fontStyle).toBe('normal')
  expect(drawn.label?.fontWeight).toBe('500')
  expect(drawn.text?.fontStyle).toBe('normal')
  expect(drawn.label?.color).not.toBe(drawn.text?.color)
  const [red, green, blue] = (drawn.label?.color.match(/\d+/g) ?? []).map(
    Number
  )
  expect(red).toBeGreaterThan(green)
  expect(red).toBeGreaterThan(blue)

  // Back in the room, the text is where the user left it
  await openRoom({ screen }, first)
  await expect(screen.getByTestId('composer-input')).toHaveText('half written')
  await screen.getByTestId('composer-send').click()
  await openRoom({ screen }, second)
  await expect(row).not.toContainText('Draft:')
})

test('Ctrl+K opens a conversation from the keyboard', async ({
  app,
  browser,
  screen
}) => {
  const name = `Switch ${String(Date.now())}`
  await createRoom(name, 'found by its name')
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })

  await browser.keyboard.press('Control+k')
  await screen.getByTestId('switcher-input').fill(name)
  // The list may still be syncing a large account: Enter once it shows
  await expect(screen.getByTestId('switcher-option').first()).toContainText(
    name,
    { timeout: 30_000 }
  )
  await browser.keyboard.press('Enter')

  await expect(screen.getByTestId('timeline')).toContainText(
    'found by its name',
    { timeout: 30_000 }
  )
  // Picked with a key, and still ready to type (D509)
  await expect(screen.getByTestId('composer-input')).toBeFocused()
})

test('Spotchat finds a message this device has read and opens it at its place', async ({
  app,
  browser,
  screen
}) => {
  const name = `Spot messages ${String(Date.now())}`
  const word = `zebracode${String(Date.now())}`
  await createRoom(name, `the ${word} lives here`)
  await signIn({ app, browser, screen })
  // Read once, so that the local index holds it (D21)
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('timeline')).toContainText(word, {
    timeout: 30_000
  })

  await browser.keyboard.press('Control+k')
  await screen.getByTestId('switcher-input').fill(word)
  const messages = screen.getByTestId('switcher-messages')
  await expect(messages).toContainText(name, { timeout: 10_000 })
  // The word typed is marked in the message
  await expect(messages.getByTestId('highlight').first()).toHaveText(word)
  await expectNoAxeViolations(browser)
  await messages.getByTestId('switcher-option').first().click()

  await expect(screen.getByTestId('switcher-input')).toHaveCount(0)
  await expect(browser).toHaveURL(/\?event=/)
})

test('the room list search finds a message and opens it with its words marked', async ({
  app,
  browser,
  screen
}) => {
  const name = `List messages ${String(Date.now())}`
  const word = `quokkacode${String(Date.now())}`
  await createRoom(name, `the ${word} lives here`)
  await signIn({ app, browser, screen })
  // Read once, so that the local index holds it (D21)
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('timeline')).toContainText(word, {
    timeout: 30_000
  })
  await app.open('/')

  await screen.getByTestId('room-list-search').fill(word)
  const row = screen.getByTestId('message-row')
  await expect(row).toContainText(name, { timeout: 10_000 })
  // Under its titled section, the room's own name matching nothing (D238)
  await expect(
    screen.getByRole('heading', { name: 'Messages', exact: true })
  ).toBeVisible()
  await expect(row.getByTestId('highlight').first()).toHaveText(word)
  await row.click()

  await expect(browser).toHaveURL(/\?event=.*&q=/)
  const found = screen.getByTestId('message').filter({ hasText: word })
  await expect(found).toHaveAttribute('data-highlighted', 'true', {
    timeout: 30_000
  })
  await expect(found.getByTestId('highlight')).toHaveText(word)
})

test('a word closed with a space matches whole, and the chips filter the messages found', async ({
  app,
  browser,
  screen
}) => {
  const name = `Whole word ${String(Date.now())}`
  const word = `okapicode${String(Date.now())}`
  await createRoom(name, `the ${word}s live here`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('timeline')).toContainText(word, {
    timeout: 30_000
  })
  await app.open('/')

  // Part of a word finds it; the word closed by a space does not (D392)
  await screen.getByTestId('room-list-search').fill(word)
  await expect(screen.getByTestId('message-row')).toContainText(name, {
    timeout: 10_000
  })
  await screen.getByTestId('room-list-search').fill(`${word} `)
  await expect(screen.getByTestId('message-row')).toHaveCount(0, {
    timeout: 10_000
  })
  // A chip that cannot hold the room hides its messages too
  await screen.getByTestId('room-list-search').fill(word)
  await expect(screen.getByTestId('message-row')).toBeVisible({
    timeout: 10_000
  })
  await screen.getByTestId('room-view-directs').click()
  await expect(screen.getByTestId('message-row')).toHaveCount(0)
})

test('the search of the room list groups its results in titled sections', async ({
  app,
  browser,
  screen
}) => {
  const name = `Sectioned ${String(Date.now())}`
  await createRoom(name, 'hello')
  await signIn({ app, browser, screen })
  await screen.getByTestId('room-list-search').fill(name)
  await expect(screen.getByRole('heading', { name: 'Groups' })).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('room-list')).toContainText(name)
  // Nothing matches as a person or as a message: no empty section
  await expect(screen.getByRole('heading', { name: 'Global' })).toHaveCount(0)
  await screen.getByTestId('room-list-search').fill('alice')
  await expect(screen.getByRole('heading', { name: 'Global' })).toBeVisible({
    timeout: 30_000
  })
})

test('Spotchat offers to create the channel nothing matched', async ({
  app,
  browser,
  screen
}) => {
  const name = `Nowhere ${String(Date.now())}`
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })

  await browser.keyboard.press('Control+k')
  await screen.getByTestId('switcher-input').fill(name)
  await expectNoAxeViolations(browser)
  await screen.getByTestId('switcher-create').click({ timeout: 10_000 })

  // The page of a new group, named as typed
  await expect(screen.getByTestId('switcher-input')).toHaveCount(0)
  await expect(screen.getByTestId('create-name')).toHaveValue(name)
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByRole('heading', { level: 1, name })).toBeVisible({
    timeout: 30_000
  })
})

test('Spotchat joins a channel of the public directory', async ({
  app,
  browser,
  screen
}) => {
  const name = `Lobby ${String(Date.now())}`
  await createPublicRoom(name)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })

  // A second Ctrl+K closes it, as Spotlight
  await browser.keyboard.press('Control+k')
  await expect(screen.getByTestId('switcher-input')).toBeVisible()
  await browser.keyboard.press('Control+k')
  await expect(screen.getByTestId('switcher-input')).toHaveCount(0)

  await browser.keyboard.press('Control+k')
  // Empty, it lists the conversations of the user
  await expect(screen.getByTestId('switcher-rooms')).toBeVisible()
  await expectNoAxeViolations(browser)
  await screen.getByTestId('switcher-input').fill(name)
  const directory = screen.getByTestId('switcher-directory')
  await expect(directory).toContainText(name, { timeout: 10_000 })
  await expectNoAxeViolations(browser)
  await browser.keyboard.press('Enter')

  await expect(screen.getByTestId('switcher-input')).toHaveCount(0)
  await expect(
    screen.getByTestId('room-row').filter({ hasText: name })
  ).toBeVisible({ timeout: 30_000 })
})

test('the search of the room list finds a public space of the directory', async ({
  app,
  browser,
  screen
}) => {
  const name = `Open space ${String(Date.now())}`
  await createPublicRoom(name, { isSpace: true })
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })

  await screen.getByTestId('room-list-search').fill(name)
  const row = screen.getByTestId('directory-row').filter({ hasText: name })
  await expect(row).toBeVisible({ timeout: 10_000 })
  await expectNoAxeViolations(browser)
  await row.click()

  // Joined: it is now one of her rooms
  await expect(
    screen.getByTestId('room-row').filter({ hasText: name })
  ).toBeVisible({ timeout: 30_000 })
})

test('a channel is public only when its creator asks', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await signIn({ app, browser, screen })
  const create = async (name: string, isPublic: boolean): Promise<void> => {
    await screen.getByTestId('create-room').click()
    await screen.getByTestId('create-group').click()
    await screen.getByTestId('create-group-next').click()
    await screen.getByTestId('create-name').fill(name)
    const box = screen.getByTestId('create-public')
    await expect(box).not.toBeChecked()
    if (isPublic) await box.check()
    await screen.getByTestId('create-submit').click()
    await expect(
      screen.getByTestId('room-row').filter({ hasText: name })
    ).toBeVisible({ timeout: 30_000 })
    // The new room is open: the screen of the room list it was created from
    // is gone, and the next « New conversation » opens on the one that stays
    await expect(screen.getByRole('heading', { level: 1, name })).toBeVisible({
      timeout: 30_000
    })
  }

  await create(`Open ${stamp}`, true)
  await create(`Closed ${stamp}`, false)

  await expect
    .poll(() => publicRoomNames(stamp), { timeout: 10_000 })
    .toEqual([`Open ${stamp}`])
})

test('Spotchat asks to join a channel on approval', async ({
  app,
  browser,
  screen
}) => {
  const name = `Knock ${String(Date.now())}`
  const roomId = await aliceKnockRoom(name)
  await signIn({ app, browser, screen }, 'bob')
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })

  await browser.keyboard.press('Control+k')
  await screen.getByTestId('switcher-input').fill(name)
  const directory = screen.getByTestId('switcher-directory')
  await expect(directory).toContainText(name, { timeout: 10_000 })
  await expect(directory).toContainText('Ask to join')
  await browser.keyboard.press('Enter')

  // A request, not a join that the homeserver refuses: Spotchat stays open
  await expect(screen.getByTestId('switcher-asked')).toBeVisible()
  await expect(screen.getByTestId('switcher-error')).toHaveCount(0)
  await expect
    .poll(() => membershipOf(roomId, '@bob:localhost'), { timeout: 30_000 })
    .toBe('knock')
})

test('Spotchat lists a message sent from this device once, even after a reload', async ({
  app,
  browser,
  screen
}) => {
  const name = `Spot once ${String(Date.now())}`
  const word = `onecode${String(Date.now())}`
  await createRoom(name, 'hello once')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen.getByTestId('composer-input').fill(`plain ${word}`)
  await screen.getByTestId('composer-send').click()
  await expect(screen.getByTestId('timeline')).toContainText(word, {
    timeout: 30_000
  })

  const findOnce = async (): Promise<void> => {
    await browser.keyboard.press('Control+k')
    await screen.getByTestId('switcher-input').fill(word)
    const options = screen
      .getByTestId('switcher-messages')
      .getByTestId('switcher-option')
    await expect(options).toHaveCount(1, { timeout: 10_000 })
    await browser.keyboard.press('Escape')
  }
  await findOnce()
  await app.open('/')
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })
  await findOnce()
})

// The app says what is missing in the language of the app, never the bubble
// of the browser; a feed's public switch never names Spotchat (QA audit)
test('an empty name is said under the field of a new feed', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-feed').click()
  await expect(screen.getByText(/Spotchat/)).toHaveCount(0)

  await screen.getByTestId('create-submit').click()

  await expect(screen.getByText('This field cannot be empty.')).toBeVisible({
    timeout: 10_000
  })
  await expect(screen.getByTestId('create-name')).toBeFocused()
})

test('a pinned channel comes first under its space, and shows no space name at the top', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Pin space ${stamp}`
  const older = `Pin older ${stamp}`
  const newer = `Pin newer ${stamp}`
  const { spaceId } = await createSpaceWithChannel(space, older)
  await addChannelToSpace(spaceId, newer)
  await signIn({ app, browser, screen })
  const rows = screen.getByTestId('room-row')
  const olderRow = rows.filter({ hasText: older })
  await expect(olderRow.first()).toBeVisible({ timeout: 30_000 })

  // The older channel would come after the newer one: pin it
  await olderRow.first().hover()
  await screen
    .getByRole('button', { name: `Options for ${older}` })
    .first()
    .click()
  await screen.getByTestId('toggle-favourite').click()

  // Under its space, the pinned channel is before the other one
  await expect
    .poll(async () => {
      const names = await screen.getByTestId('room-name').allTextContents()
      const at = names.lastIndexOf(older)
      return at > names.indexOf(space) && at < names.lastIndexOf(newer)
    })
    .toBe(true)

  // The pinned row at the top of the list does not name its space
  await expect(rows.first().getByTestId('room-name')).toHaveText(older)
  await expect(rows.first().getByTestId('room-row-detail')).toHaveCount(0)
})
