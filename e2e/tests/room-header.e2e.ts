// The header of a conversation (D75, D186): its « … » menu, blocking the
// other person of a direct message, deleting a chat for oneself, and adding
// the other person to the contacts.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import {
  aliceDirectRoomWithStranger,
  aliceIgnores,
  bobSays,
  createEmptyRoom,
  createRoom,
  createRoomAlone,
  createRoomWithOldMessage,
  leaveAs
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user blocks the other person of a direct message, then unblocks them from the bar', async ({
  app,
  browser,
  screen
}) => {
  const { roomId } = await aliceDirectRoomWithStranger()
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })

  await screen.getByTestId('header-more').click()
  await expect(screen.getByTestId('menu-view-contact')).toBeVisible()
  await screen.getByTestId('menu-block').click()
  await screen.getByTestId('confirm').click()

  // The composer gives way to « Unblock user »
  await expect(screen.getByTestId('unblock-bar')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('composer-input')).toHaveCount(0)

  await screen.getByTestId('unblock-user').click()
  const dialog = screen.getByRole('dialog', { name: /^Unblock .+\?$/ })
  await expect(dialog).toContainText(
    "They won't be notified that you unblocked them."
  )
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(screen.getByTestId('unblock-bar')).toBeVisible()

  await screen.getByTestId('unblock-user').click()
  await screen.getByTestId('confirm').click()
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('unblock-bar')).toHaveCount(0)
})

test('a user deletes a chat for themselves: it leaves the list and its history, until a new message', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Delete ${stamp}`
  const roomId = await createRoom(name, `Old ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('timeline')).toContainText(`Old ${stamp}`, {
    timeout: 30_000
  })

  await screen.getByTestId('header-more').click()
  await screen.getByTestId('menu-delete-chat').click()
  await expect(
    screen.getByRole('dialog', { name: 'Delete this chat?' })
  ).toContainText('You stay a member')
  await screen.getByTestId('confirm').click()
  // A notice with Undo, no timer (D374)
  await expect(screen.getByTestId('chat-deleted-notice')).toContainText(
    'Chat deleted'
  )

  // Gone from the list, history hidden when the room is opened by its link
  const row = screen
    .getByTestId('room-row')
    .filter({ has: screen.getByText(name, { exact: true }) })
  await expect(row).toHaveCount(0, { timeout: 30_000 })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('timeline')).not.toContainText(`Old ${stamp}`)

  // A newer message brings the room back, without the old history
  await bobSays(roomId, `New ${stamp}`)
  await expect(row).toHaveCount(1, { timeout: 30_000 })
  await expect(screen.getByTestId('timeline')).toContainText(`New ${stamp}`, {
    timeout: 30_000
  })
  await expect(screen.getByTestId('timeline')).not.toContainText(`Old ${stamp}`)
  // The top of the timeline says what was deleted
  await expect(screen.getByTestId('chat-deleted-before')).toContainText(
    'You deleted the earlier messages on'
  )
})

test('Undo on the Chat deleted notice brings the chat and its history back (D374)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Undo ${stamp}`
  await createRoom(name, `Old ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('timeline')).toContainText(`Old ${stamp}`, {
    timeout: 30_000
  })
  await screen.getByTestId('header-more').click()
  await screen.getByTestId('menu-delete-chat').click()
  await screen.getByTestId('confirm').click()
  const row = screen
    .getByTestId('room-row')
    .filter({ has: screen.getByText(name, { exact: true }) })
  await expect(row).toHaveCount(0, { timeout: 30_000 })

  await screen.getByTestId('chat-deleted-undo').click()
  await expect(row).toHaveCount(1, { timeout: 30_000 })
  await expect(screen.getByTestId('chat-deleted-notice')).toHaveCount(0)
  await row.click()
  await expect(screen.getByTestId('timeline')).toContainText(`Old ${stamp}`, {
    timeout: 30_000
  })
})

test('a user adds the other person of a direct message from their Contact info, with no banner, then removes them', async ({
  app,
  browser,
  screen
}) => {
  const { roomId } = await aliceDirectRoomWithStranger()
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await showRoomInfo({ screen })

  // A row of the card, just above « Share contact », as in a profile
  const panel = screen.getByTestId('info-panel')
  const contact = panel.getByTestId('profile-contact')
  await expect(contact).toHaveText('Add to contacts', { timeout: 30_000 })
  const contactBox = await contact.boundingBox()
  const shareBox = await panel.getByTestId('share-contact').boundingBox()
  if (!contactBox || !shareBox) throw new Error('a row of the card has no box')
  expect(Math.abs(contactBox.y + contactBox.height - shareBox.y)).toBeLessThan(
    2
  )
  await expect(screen.getByTestId('add-contact-banner')).toHaveCount(0)

  // On a large screen the « … » of the header does not offer it (D586)
  await screen.getByTestId('header-more').click()
  await expect(screen.getByTestId('menu-view-contact')).toBeVisible()
  await expect(screen.getByTestId('menu-add-contact')).toHaveCount(0)
  await browser.keyboard.press('Escape')
  await expect(screen.getByTestId('menu-view-contact')).toHaveCount(0)

  await contact.click()
  // A toast confirms it (#571)
  await expect(screen.getByTestId('contact-added')).toContainText(
    'added to your contacts'
  )
  await expect(contact).toHaveText('Remove from contacts', { timeout: 30_000 })

  await contact.click()
  await expect(contact).toHaveText('Add to contacts', { timeout: 30_000 })
  await expect(screen.getByTestId('add-contact-banner')).toHaveCount(0)
})

test('on a phone, « Add to contacts » is in the « … » menu of the header, with no banner (D473)', async ({
  app,
  browser,
  screen
}) => {
  const { roomId } = await aliceDirectRoomWithStranger()
  // Too many bars stack under the header of a phone
  await browser.setViewport({ width: 390, height: 844 })
  await signIn({ app, browser, screen })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await expect(screen.getByTestId('header-more')).toBeVisible({
    timeout: 30_000
  })

  await screen.getByTestId('header-more').click()
  const add = screen.getByRole('menuitem').filter({ hasText: 'to contacts' })
  await expect(add).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('add-contact-banner')).toHaveCount(0)
  await add.click()
  await expect(screen.getByTestId('contact-added')).toContainText(
    'added to your contacts',
    { timeout: 30_000 }
  )
  // In the book now: the menu no longer offers it
  await screen.getByTestId('header-more').click()
  await expect(screen.getByTestId('menu-view-contact')).toBeVisible()
  await expect(
    screen.getByRole('menuitem').filter({ hasText: 'to contacts' })
  ).toHaveCount(0)
  await expect(screen.getByTestId('add-contact-banner')).toHaveCount(0)
})

test('the header menu holds Report, Group info, Delete chat and Leave room only; the row menu has no Low priority and opens on a right click (D231)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Menus ${stamp}`
  await createRoom(name, `Hello ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('header-more').click()
  const report = screen.getByTestId('menu-report')
  await expect(report).toBeVisible()
  await expect(report).toHaveText('Report')
  await expect(screen.getByTestId('menu-room-info')).toBeVisible()
  await expect(screen.getByTestId('menu-delete-chat')).toBeVisible()
  await expect(screen.getByTestId('menu-leave')).toBeVisible()
  // The icon of a destructive item is as red as its label, the others' not
  const colours = await browser.evaluate(() => {
    const colour = (id: string): string[] => {
      const item = document.querySelector(`[data-testid="${id}"]`)
      return [item, item?.querySelector('svg')].map(element =>
        element ? getComputedStyle(element).color : ''
      )
    }
    return { leave: colour('menu-leave'), report: colour('menu-report') }
  })
  expect(colours.leave[1]).toBe(colours.leave[0])
  expect(colours.report[1]).not.toBe(colours.leave[0])
  for (const gone of [
    'menu-medias',
    'menu-share-link',
    'menu-notifications',
    'menu-more'
  ]) {
    await expect(screen.getByTestId(gone)).toHaveCount(0)
  }
  await screen.getByTestId('menu-room-info').click()
  await expect(screen.getByTestId('info-tab-media')).toBeVisible()

  // The row: a right click opens its menu, at the pointer
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row).toBeVisible()
  // The runner has no right click: the event it would send
  await browser.evaluate(text => {
    const element = [
      ...document.querySelectorAll('[data-testid="room-row"]')
    ].find(candidate => candidate.textContent.includes(text))
    if (!element) throw new Error(`no row ${text}`)
    element.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    )
  }, name)
  await expect(screen.getByTestId('toggle-favourite')).toBeVisible()
  await expect(screen.getByTestId('toggle-low-priority')).toHaveCount(0)
  await screen.getByTestId('toggle-favourite').click()
  await expect(row.getByTestId('room-pinned')).toBeVisible({ timeout: 30_000 })
})

test('a direct room whose other person left keeps their name, and is no place to forward to', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const from = `Forward ${stamp}`
  await createRoom(from, `worth sharing ${stamp}`)
  const { roomId, strangerId, stranger } = await aliceDirectRoomWithStranger()
  const name = strangerId.slice(1).split(':')[0] ?? ''
  await leaveAs(stranger, roomId)
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await expect(row).not.toContainText(':localhost')
  await row.click()
  await expect(screen.getByTestId('user-unavailable')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByRole('heading', { name })).toHaveText(name)

  await openRoom({ screen }, from)
  const message = screen.getByTestId('message').filter({
    hasText: `worth sharing ${stamp}`
  })
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-forward').click()
  await screen.getByTestId('forward-filter').fill(stamp)
  // The room of the message itself is no target either
  await expect(screen.getByTestId('forward-room')).toHaveCount(0)
  await screen.getByTestId('forward-filter').fill(name)
  await expect(screen.getByTestId('forward-room')).toHaveCount(0)
})

test('a direct room with a blocked person says so, not « Congratulations on your new chat! »', async ({
  app,
  browser,
  screen
}) => {
  const { roomId, strangerId } = await aliceDirectRoomWithStranger()
  await aliceIgnores(strangerId)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await expect(screen.getByTestId('unblock-bar')).toBeVisible({
    timeout: 30_000
  })
  await expect(
    screen.getByText('Congratulations on your new chat!')
  ).toHaveCount(0)
  await expect(
    screen.getByText('You blocked this person: their messages are hidden.')
  ).toBeVisible()
})

test('a new room, or one with a short history, offers no « Load earlier messages »', async ({
  app,
  browser,
  screen
}) => {
  const stamp = Date.now()
  const fresh = `Fresh ${stamp}`
  const short = `Short ${stamp}`
  await signIn({ app, browser, screen })
  // Born while the app is open, as a room made in the app is
  await createEmptyRoom(fresh)
  await createRoomAlone(short, `Only ${stamp}`)
  await openRoom({ screen }, fresh)
  await expect(
    screen.getByText('Congratulations on your new chat!')
  ).toBeVisible({ timeout: 30_000 })
  await expect(
    screen.getByRole('button', { name: 'Load earlier messages' })
  ).toHaveCount(0)
  await openRoom({ screen }, short)
  await expect(screen.getByText(`Only ${stamp}`)).toBeVisible({
    timeout: 30_000
  })
  await expect(
    screen.getByRole('button', { name: 'Load earlier messages' })
  ).toHaveCount(0)
})

test('the header menu goes to a date and to the beginning of the conversation (workshop 2026-10-22)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Jumps ${stamp}`
  await createRoom(name, `first ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('header-more').click()
  await screen.getByTestId('menu-jump-to-date').click()
  await screen.getByTestId('jump-go').click()
  await expect(
    screen.getByTestId('message').filter({ hasText: `first ${stamp}` })
  ).toHaveAttribute('data-highlighted', 'true')

  await screen.getByTestId('header-more').click()
  await screen.getByTestId('menu-jump-to-start').click()
  await expect(
    screen.getByTestId('message').filter({ hasText: `first ${stamp}` })
  ).toHaveAttribute('data-highlighted', 'true')
})

test('« Jump to the beginning » of a long room reaches the first message in a couple of requests, not one page after the other', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Long jump ${stamp}`
  // 100 messages after the first: more than three pages of 30
  await createRoomWithOldMessage(name, `first ${stamp}`, 100)
  // The client runs in the page, so that the route below sees its requests
  await browser.addInitScript(
    'Object.defineProperty(window, "SharedWorker", { value: undefined })'
  )
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByText('filler 99')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByText(`first ${stamp}`)).toHaveCount(0)

  const pagings: string[] = []
  await browser.route(
    /\/_matrix\/client\/v3\/rooms\/[^/]+\/messages/,
    route => {
      pagings.push(route.request().url())
      return route.continue()
    }
  )
  await screen.getByTestId('header-more').click()
  await screen.getByTestId('menu-jump-to-start').click()
  await expect(
    screen.getByTestId('message').filter({ hasText: `first ${stamp}` })
  ).toHaveAttribute('data-highlighted', 'true', { timeout: 30_000 })
  // Exactly one press, exactly one request for the first message (issue
  // #1357: a loop sent hundreds), still one once the jump has settled. The
  // view then loads the next page around that message, with a `from`: normal.
  // No fixed alternative in docs/e2e.md; nothing to wait for when the thing
  // to prove is that no more request comes.
  await new Promise(resolve => setTimeout(resolve, 1_000))
  const forward = pagings
    .map(url => new URL(url).searchParams)
    .filter(params => params.get('dir') === 'f')
  expect(forward.filter(params => !params.has('from'))).toHaveLength(1)
  // The first message plus the next page of the view: two requests, where a
  // page of 30 at a time from the bottom would be 4
  expect(pagings.length).toBeLessThanOrEqual(2)
})

test('the room info goes to a date too, and its search takes the whole width', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Info jump ${stamp}`
  await createRoom(name, `first ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  await screen.getByTestId('info-more').click()
  await screen.getByTestId('jump-to-date').click()
  await screen.getByTestId('jump-go').click()
  await expect(
    screen.getByTestId('message').filter({ hasText: `first ${stamp}` })
  ).toHaveAttribute('data-highlighted', 'true')

  await screen.getByTestId('header-search').click()
  const panel = screen.getByTestId('info-panel')
  const field = panel.getByTestId('room-search')
  await expect(field).toBeFocused({ timeout: 30_000 })
  // The field runs to the right edge of the panel, 16 px of padding aside
  const [fieldBox, panelBox] = await Promise.all([
    field.boundingBox(),
    panel.boundingBox()
  ])
  expect(
    (panelBox?.x ?? 0) +
      (panelBox?.width ?? 0) -
      ((fieldBox?.x ?? 0) + (fieldBox?.width ?? 0))
  ).toBeLessThan(80)
})

test('a direct room whose other person left shows a ghost and « Discussion with … » in the list and the header, a normal one neither (D672)', async ({
  app,
  browser,
  screen
}) => {
  const gone = await aliceDirectRoomWithStranger()
  const goneName = gone.strangerId.slice(1).split(':')[0] ?? ''
  await leaveAs(gone.stranger, gone.roomId)
  const here = await aliceDirectRoomWithStranger()
  const hereName = here.strangerId.slice(1).split(':')[0] ?? ''
  await signIn({ app, browser, screen })

  const goneRow = screen.getByTestId('room-row').filter({ hasText: goneName })
  await expect(goneRow).toBeVisible({ timeout: 30_000 })
  await expect(goneRow.getByTestId('ghost-avatar')).toBeVisible()
  await expect(goneRow).toContainText(`Discussion with ${goneName}`)

  const hereRow = screen.getByTestId('room-row').filter({ hasText: hereName })
  await expect(hereRow).toBeVisible({ timeout: 30_000 })
  await expect(hereRow.getByTestId('ghost-avatar')).toHaveCount(0)
  await expect(hereRow).not.toContainText('Discussion with')

  await goneRow.click()
  await expect(screen.getByTestId('user-unavailable')).toBeVisible({
    timeout: 30_000
  })
  const header = screen.getByTestId('pane-header')
  await expect(header.getByTestId('ghost-avatar')).toBeVisible()
  await expect(
    header.getByRole('heading', {
      level: 1,
      name: `Discussion with ${goneName}`
    })
  ).toBeVisible()

  await hereRow.click()
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
  await expect(header.getByTestId('ghost-avatar')).toHaveCount(0)
  await expect(
    header.getByRole('heading', { level: 1, name: hereName })
  ).toBeVisible()
})

test('a user mutes a room from the header once the Unread filter has dropped its row (#1546)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Mute header ${String(Date.now())}`
  await createRoom(name, 'Read me, then mute me')
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row).toBeVisible({ timeout: 30_000 })

  // From /, the Unread chip is kept while the row opens
  const unread = screen.getByTestId('room-view-unread')
  await unread.click()
  await expect(row).toBeVisible()
  await row.click()
  await expect(screen.getByTestId('timeline')).toContainText(
    'Read me, then mute me',
    { timeout: 30_000 }
  )
  // Read, the row leaves the filter, and its row menu with it
  await expect(row).toHaveCount(0, { timeout: 30_000 })
  await expect(unread).toHaveAttribute('aria-pressed', 'true')

  await screen.getByTestId('header-more').click()
  await expect(screen.getByTestId('menu-toggle-mute')).toHaveText('Mute')
  await screen.getByTestId('menu-toggle-mute').click()
  await expect(screen.getByTestId('menu-toggle-mute')).toHaveCount(0)

  // The menu offers the opposite at once
  await screen.getByTestId('header-more').click()
  await expect(screen.getByTestId('menu-toggle-mute')).toHaveText('Unmute')
})
