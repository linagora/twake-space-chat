import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn, untilUnlocked } from './flows'
import {
  bobRoomAliceJoined,
  bobSays,
  bobShowsHisEmail,
  createDirectRoom,
  bobInAliceAddressBook,
  createRoomWithStranger
} from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user finds a contact in the address book and writes to them', async ({
  app,
  browser,
  screen
}) => {
  await bobInAliceAddressBook()
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // Nothing selected: the empty state carries its illustration (Swann, V3)
  const picture = screen.getByTestId('empty-illustration')
  await expect(picture).toBeVisible()

  await screen.getByTestId('nav-contacts').click()
  const list = screen.getByTestId('contacts')
  const bob = screen.getByTestId('contact').filter({ hasText: 'bob' })
  await expect(picture).toBeVisible()
  await expect(bob.first()).toBeVisible({ timeout: 30_000 })
  // Never the user: a conversation with oneself does not open
  await expect(list).not.toContainText('@alice:localhost')

  // The search keeps the contacts that match, the letters typed in bold
  await screen.getByTestId('contacts-search').fill('bo')
  await expect(bob.first().getByTestId('highlight').first()).toHaveText(/bo/i)
  await expect(list).not.toContainText('alice@twake.test')

  // A contact opens the direct conversation with them
  await bob.first().click()
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('nav-chat')).toHaveAttribute(
    'aria-current',
    'page'
  )
})

test('a user adds a person to the contacts from their profile, then removes them', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Contact ${stamp}`
  const { strangerId } = await createRoomWithStranger(name, `Hello ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen
    .getByTestId('message')
    .filter({ hasText: `Hello ${stamp}` })
    .getByTestId('message-author')
    .first()
    .click()
  const panel = screen.getByTestId('profile-panel')
  await expect(panel).toContainText(strangerId)
  // A row of the card, just above « Share contact », no « More » (D646)
  await expect(panel.getByTestId('profile-more')).toHaveCount(0)
  const contact = panel.getByTestId('profile-contact')
  await expect(contact).toHaveText('Add to contacts', { timeout: 30_000 })
  const contactBox = await contact.boundingBox()
  const shareBox = await panel.getByTestId('share-contact').boundingBox()
  expect(
    Math.abs(
      (contactBox?.y ?? 0) + (contactBox?.height ?? 0) - (shareBox?.y ?? 0)
    )
  ).toBeLessThan(2)
  await contact.click()
  // A toast confirms it (#571)
  await expect(screen.getByTestId('contact-added')).toContainText(
    'added to your contacts'
  )
  await expect(contact).toHaveText('Remove from contacts', { timeout: 30_000 })

  // The address book at ToM has them now
  await screen.getByTestId('nav-contacts').click()
  await screen.getByTestId('contacts-search').fill(strangerId.slice(1, 12))
  await expect(screen.getByTestId('contact').first()).toBeVisible({
    timeout: 30_000
  })

  await screen.getByTestId('nav-chat').click()
  await openRoom({ screen }, name)
  await screen
    .getByTestId('message')
    .filter({ hasText: `Hello ${stamp}` })
    .getByTestId('message-author')
    .first()
    .click()
  const again = screen
    .getByTestId('profile-panel')
    .getByTestId('profile-contact')
  await expect(again).toHaveText('Remove from contacts', { timeout: 30_000 })
  await again.click()
  await expect(again).toHaveText('Add to contacts', { timeout: 30_000 })
})

const MAILPIT = 'http://127.0.0.1:8025'

/** The texts of the mails Mailpit caught for `address`. */
async function mailsTo(address: string): Promise<string[]> {
  const found = (await (
    await fetch(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`
    )
  ).json()) as { messages: { ID: string }[] }
  return Promise.all(
    found.messages.map(
      async ({ ID }) =>
        (
          (await (await fetch(`${MAILPIT}/api/v1/message/${ID}`)).json()) as {
            Text: string
          }
        ).Text
    )
  )
}

test('the invitations a user sent are listed with their status, and the e-mail arrives', async ({
  app,
  browser,
  screen
}) => {
  const address = `friend${String(Date.now())}@example.com`
  await signIn({ app, browser, screen })
  await screen.getByTestId('nav-contacts').click()
  await screen.getByTestId('contacts-search').fill(address)
  await screen.getByTestId('contacts-invite').click()
  await expect(screen.getByTestId('contacts-search')).toHaveValue('')

  const row = screen.getByTestId('sent-invitation').filter({ hasText: address })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await expect(row).toContainText('Pending')

  // ToM sent it: one mail, from alice, with the link to sign up
  await expect
    .poll(async () => (await mailsTo(address)).length, { timeout: 30_000 })
    .toBe(1)
  const [text] = await mailsTo(address)
  // Her display name, which the profile test may have changed (D239)
  expect(text).toMatch(/alice[^\n]* has invited you/i)
  expect(text).toMatch(/invitation_token=[\w-]+/)
})

test('the search of the room list finds contacts too, and writes to them', async ({
  app,
  browser,
  screen
}) => {
  await bobInAliceAddressBook()
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // Under the rooms, the people of the directory that match (D147)
  await screen.getByTestId('room-list-search').fill('bob')
  const bob = screen.getByTestId('contact-row').filter({ hasText: '@bob:' })
  await expect(bob.first()).toBeVisible({ timeout: 30_000 })
  await expect(bob.first().getByTestId('highlight').first()).toHaveText(/bob/i)

  // A contact opens the direct conversation with them, and the search ends
  await bob.first().click()
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('room-list-search')).toHaveValue('')
})

test('Spotchat opens from the Contacts tab', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('nav-contacts').click()
  await browser.keyboard.press('Control+k')
  await expect(screen.getByTestId('switcher-input')).toBeVisible()
})

test('Spotchat finds people by their name and writes to them', async ({
  app,
  browser,
  screen
}) => {
  await bobInAliceAddressBook()
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // The address book and the directory, not only the titles of rooms (D515):
  // bob's direct room if alice has one, else bob among the people
  await browser.keyboard.press('Control+k')
  await screen.getByTestId('switcher-input').fill('bob')
  await expect(screen.getByTestId('switcher-option').first()).toContainText(
    /bob/i,
    { timeout: 30_000 }
  )
  await expectNoAxeViolations(browser)
  await browser.keyboard.press('Enter')
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
})

// The design review (D205): Chats, Contacts and Activity share the title,
// the height of a row and the size of an avatar
test('the tabs of the left column share the title, rows and avatars of the room list', async ({
  app,
  browser,
  screen
}) => {
  await bobInAliceAddressBook()
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await untilUnlocked({ screen })
  const measure = (row: string): Promise<number[]> =>
    browser.evaluate(selector => {
      const title = document.querySelector('h1')
      const first = document.querySelector(selector)
      // The first square box of the row: its avatar
      const avatar = [...(first?.querySelectorAll('*') ?? [])].find(node => {
        const { width, height } = node.getBoundingClientRect()
        return width >= 16 && Math.round(width) === Math.round(height)
      })
      if (!title || !first || !avatar) throw new Error('nothing to measure')
      return [
        parseFloat(getComputedStyle(title).fontSize),
        first.getBoundingClientRect().height,
        avatar.getBoundingClientRect().width
      ].map(Math.round)
    }, row)

  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })
  const chats = await measure('[data-testid="room-row"]')
  expect(chats).toEqual([22, 56, 48])

  // The header must not jump between the tabs: title, actions, search box
  const header = (actions: string[], search: string): Promise<number[][]> =>
    browser.evaluate(
      ([ids, field]) => {
        const box = (node: Element | null): number[] => {
          if (!node) throw new Error('nothing to measure')
          const r = node.getBoundingClientRect()
          return [r.x, r.y, r.width, r.height].map(Math.round)
        }
        const input = document.querySelector(`[data-testid="${field}"]`)
        return [
          box(document.querySelector('h1')),
          ...ids.map(id =>
            box(document.querySelector(`[data-testid="${id}"]`))
          ),
          box(input?.closest('.MuiInputBase-root') ?? null)
        ]
      },
      [actions, search] as [string[], string]
    )
  const chatsHeader = await header(
    ['nav-dnd', 'create-room'],
    'room-list-search'
  )

  await screen.getByTestId('nav-contacts').click()
  await expect(
    screen.getByTestId('contact').filter({ hasText: 'bob' }).first()
  ).toBeVisible({ timeout: 30_000 })
  expect(await measure('[data-testid="contact"]')).toEqual(chats)
  const contactsHeader = await header(
    ['contacts-share', 'contacts-add'],
    'contacts-search'
  )
  // [title, first action, second action, search] as [x, y, width, height]
  // (the width of the title is its text's, not a place on the screen)
  const gaps = contactsHeader.map((box, i) =>
    box.map((value, j) =>
      i === 0 && j === 2 ? 0 : Math.abs(value - chatsHeader[i][j])
    )
  )
  expect(
    gaps.flat().every(gap => gap <= 1),
    JSON.stringify({ gaps, chatsHeader, contactsHeader })
  ).toBe(true)
  // A name typed in lower case starts with a capital (D209)
  const firstLetter = await browser.evaluate(() => {
    const name = document.querySelector(
      '[data-testid="contact"] .MuiListItemText-primary'
    )
    return name ? getComputedStyle(name, '::first-letter').textTransform : ''
  })
  expect(firstLetter).toBe('uppercase')

  await screen.getByTestId('nav-chat').click()
  await screen.getByTestId('nav-activity').click()
  await expect(screen.getByTestId('activity')).toBeVisible()
  const title = await browser.evaluate(() => {
    const h1 = document.querySelector('h1')
    return h1 ? Math.round(parseFloat(getComputedStyle(h1).fontSize)) : 0
  })
  expect(title).toBe(chats[0])
})

// The address book comes from ToM, not from the sync: a message of someone
// else must not ask for it again
test('the room list does not read the whole address book, the search of everything does', async ({
  app,
  browser,
  screen
}) => {
  let wholeBook = 0
  await browser.route('**/_twake/addressbook**', route => {
    const { method, url } = route.request
    if (method === 'GET' && !url.includes('personal=true')) wholeBook += 1
    return route.continue()
  })
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  expect(wholeBook).toBe(0)

  await screen.getByTestId('nav-contacts').click()
  await expect.poll(() => wholeBook).toBeGreaterThan(0)
})

test('a new message does not fetch the address book again', async ({
  app,
  browser,
  screen
}) => {
  const name = `Book ${Date.now()}`
  const roomId = await bobRoomAliceJoined(name)
  await bobInAliceAddressBook()
  let fetches = 0
  await browser.route('**/_twake/addressbook**', route => {
    if (route.request.method === 'GET') fetches += 1
    return route.continue()
  })
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('nav-contacts').click()
  await expect(
    screen.getByTestId('contact').filter({ hasText: 'bob' }).first()
  ).toBeVisible({ timeout: 30_000 })
  expect(fetches).toBeGreaterThan(0)

  const before = fetches
  for (const word of ['one', 'two', 'three'])
    await bobSays(roomId, `${word} ${Date.now()}`)
  // The room list takes the messages in: the sync did run
  await screen.getByTestId('nav-chat').click()
  await expect(
    screen.getByTestId('room-row').filter({ hasText: name })
  ).toContainText('three', { timeout: 30_000 })
  expect(fetches).toBe(before)
})

// The e-mail of a person is read again when the card opens: Bob shares it
// while the page stays open (nothing announces it)
test('the info of a direct room shows the e-mail Bob shared since it was last open', async ({
  app,
  browser,
  screen
}) => {
  await bobShowsHisEmail('private')
  try {
    const roomId = await createDirectRoom('hi')
    await signIn({ app, browser, screen })
    await expect(screen.getByTestId('room-list')).toBeVisible({
      timeout: 30_000
    })
    await app.open(`/rooms/${encodeURIComponent(roomId)}`)
    await showRoomInfo({ screen })
    const panel = screen.getByTestId('info-panel')
    await expect(panel).toContainText('@bob:localhost', { timeout: 30_000 })
    await expect(panel).not.toContainText('bob@twake.test')

    await bobShowsHisEmail('public')
    await screen.getByTestId('info-back').click()
    await expect(panel).toHaveCount(0)
    await showRoomInfo({ screen })
    await expect(panel).toContainText('bob@twake.test', { timeout: 30_000 })
  } finally {
    await bobShowsHisEmail('public')
  }
})

test('a user adds a contact by hand and shares their invitation link', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('nav-contacts').click()

  // « + »: a Matrix id (checked) and a name go to the address book
  await screen.getByTestId('contacts-add').click()
  await screen.getByTestId('new-contact-id').fill('bob')
  await expect(screen.getByTestId('new-contact-save')).toBeDisabled()
  await screen.getByTestId('new-contact-id').fill('@bob:localhost')
  await screen.getByTestId('new-contact-first-name').fill('Bobby')
  await screen.getByTestId('new-contact-last-name').fill('Tables')
  await screen.getByTestId('new-contact-save').click()
  const added = screen.getByRole('status').filter({ hasText: /contact added/i })
  await expect(added).toBeVisible({ timeout: 30_000 })
  const placed = await browser.evaluate(() => {
    const el = [...document.querySelectorAll('[role="status"]')].find(e =>
      /contact added/i.test(e.textContent)
    )
    if (!el) return null
    const r = el.getBoundingClientRect()
    const main = document
      .getElementById('conversation')
      ?.getBoundingClientRect()
    if (!main) return null
    return {
      offCentre: Math.abs(r.left + r.width / 2 - (main.left + main.width / 2)),
      offWindowCentre: Math.abs(r.left + r.width / 2 - window.innerWidth / 2),
      fromBottom: window.innerHeight - r.bottom,
      main: { left: main.left }
    }
  })
  // A toast, not a line of the list column (D273, D3xx): bottom centre of the
  // main pane, not of the window
  expect(placed).not.toBeNull()
  expect(placed?.offCentre).toBeLessThan(2)
  expect(placed?.offWindowCentre).toBeGreaterThan(50)
  expect(placed?.fromBottom).toBeLessThan(120)
  // Its close button dismisses it
  await added.getByLabel('Close').click()
  await expect(added).toHaveCount(0)

  // The share icon: the personal link, its QR code and a button to copy it
  await screen.getByTestId('contacts-share').click()
  const link = 'https://matrix.to/#/%40alice%3Alocalhost'
  await expect(screen.getByTestId('invite-link')).toHaveText(link)
  const qr = screen.getByTestId('verification-qr')
  await expect(qr).toBeVisible({ timeout: 30_000 })
  const bytes = await qr.getAttribute('data-qr')
  expect(Buffer.from(bytes ?? '', 'base64').toString()).toBe(link)
  await screen.getByTestId('invite-copy').click()
  // Copied, or told so where the browser refuses the clipboard
  await expect(screen.getByTestId('invite-dialog')).toContainText(
    /Copied|The browser refused the copy/
  )
  // One X closes it (review V4): no Close button next to the action
  const invite = screen.getByRole('dialog')
  await expect(invite.getByRole('button', { name: 'Close' })).toHaveCount(1)
  await expect(invite.getByRole('button', { name: 'Close' })).not.toHaveText(
    'Close'
  )
  await invite.getByRole('button', { name: 'Close' }).click()
  await expect(invite).toHaveCount(0)
})

test('a contact renamed from the info of a direct room keeps that name there', async ({
  app,
  browser,
  screen
}) => {
  await bobInAliceAddressBook()
  try {
    const roomId = await createDirectRoom('hi')
    await signIn({ app, browser, screen })
    await expect(screen.getByTestId('room-list')).toBeVisible({
      timeout: 30_000
    })
    await app.open(`/rooms/${encodeURIComponent(roomId)}`)
    await showRoomInfo({ screen })
    const panel = screen.getByTestId('info-panel')
    await expect(panel).toContainText('@bob:localhost', { timeout: 30_000 })

    // Nothing in common with the Matrix name « bob »
    const renamed = `Robert ${String(Date.now())}`
    await screen.getByTestId('info-edit').click()
    await screen.getByTestId('edit-contact-name').fill(renamed)
    await screen.getByTestId('edit-room-save').click()
    await expect(screen.getByTestId('edit-room')).toHaveCount(0, {
      timeout: 30_000
    })
    await expect(
      panel.getByRole('heading', { level: 2, name: renamed })
    ).toBeVisible({ timeout: 30_000 })
    // The same name in the room list (D302)
    await expect(screen.getByTestId('room-list')).toContainText(renamed, {
      timeout: 30_000
    })
    // The « @ » suggestions show it and find it, the Matrix name too (Bob,
    // 2026-10-23)
    const input = screen.getByTestId('composer-input')
    await input.fill('@rob')
    await expect(screen.getByTestId('mention-suggestion')).toContainText(
      renamed,
      { timeout: 30_000 }
    )
    await input.fill('@bo')
    await expect(screen.getByTestId('mention-suggestion')).toContainText(
      renamed
    )
    await input.press('Enter')
    // The Matrix name goes in the message: the given name stays private
    await expect(input).toHaveText('bob ')
    const stamp = String(Date.now())
    await input.pressSequentially(`look ${stamp}`)
    await screen.getByTestId('composer-send').click()
    // The pill opens the one profile of a person, in the side pane (?user=),
    // under the name given (Bob, 2026-10-23)
    const sent = screen.getByTestId('message').filter({ hasText: stamp })
    await sent.getByRole('link', { name: renamed }).first().click()
    const profile = screen.getByTestId('profile-panel')
    await expect(profile.getByRole('heading', { name: renamed })).toBeVisible({
      timeout: 30_000
    })
    await expect(profile.getByTestId('profile-edit')).toBeVisible()
  } finally {
    await bobInAliceAddressBook()
  }
})

test('a contact whose Matrix id nobody holds says so and can be deleted, the list never frozen', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('nav-contacts').click()

  // The grammar of a Matrix id is checked as typed; « name:server » gets its « @ »
  await screen.getByTestId('contacts-add').click()
  await screen.getByTestId('new-contact-id').fill('@мой:localhost')
  await expect(screen.getByTestId('new-contact-save')).toBeDisabled()
  await expect(screen.getByText(/enter an id like/i)).toBeVisible()
  const nobody = `nobody-${String(Date.now())}`
  await screen.getByTestId('new-contact-id').fill(`${nobody}:localhost`)
  await screen.getByTestId('new-contact-first-name').fill('Nobody')
  await screen.getByTestId('new-contact-save').click()
  await expect(
    screen.getByRole('status').filter({ hasText: /contact added/i })
  ).toBeVisible({ timeout: 30_000 })

  // Opening it: a toast within seconds, the other rows still enabled
  await screen.getByTestId('contacts-search').fill(nobody)
  await screen.getByTestId('contact').filter({ hasText: 'Nobody' }).click()
  const toast = screen
    .getByRole('status')
    .filter({ hasText: /no account answers/i })
  await expect(toast).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('contact').first()).toBeEnabled()

  await toast.getByTestId('contacts-delete-unknown').click()
  await expect(
    screen.getByTestId('contact').filter({ hasText: 'Nobody' })
  ).toHaveCount(0, { timeout: 30_000 })
})

test('a contact the user added whose server does not answer says so on the Create page and in Contacts, where it can be deleted', async ({
  app,
  browser,
  screen
}) => {
  const far = `far-${String(Date.now())}`
  // The client in the page (D19): the routes of the page see its requests.
  // The homeserver answers 502 for a person whose server is down
  await browser.addInitScript('delete window.SharedWorker')
  await browser.route('**/profile/**', route =>
    route.request.url.includes(far)
      ? route.fulfill({
          status: 502,
          headers: { 'access-control-allow-origin': '*' },
          json: { errcode: 'M_UNKNOWN', error: 'Failed to fetch profile' }
        })
      : route.continue()
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('nav-contacts').click()
  await screen.getByTestId('contacts-add').click()
  await screen.getByTestId('new-contact-id').fill(`@${far}:localhost`)
  await screen.getByTestId('new-contact-first-name').fill('Faraway')
  await screen.getByTestId('new-contact-save').click()
  await expect(
    screen.getByRole('status').filter({ hasText: /contact added/i })
  ).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('nav-chat').click()
  await screen.getByTestId('create-room').click()
  const hub = screen.getByTestId('create-hub')
  await hub.getByTestId('create-search').fill(far)
  await hub.getByTestId('create-contact').first().click()
  await expect(hub.getByTestId('contact-open-error')).toContainText(
    /server does not answer/i,
    { timeout: 30_000 }
  )

  // A wrong domain answers the same: the toast of Contacts offers the deletion
  await hub.getByTestId('create-back').click()
  await screen.getByTestId('nav-contacts').click()
  await screen.getByTestId('contacts-search').fill(far)
  const row = screen.getByTestId('contact').filter({ hasText: 'Faraway' })
  await row.click()
  const toast = screen
    .getByRole('status')
    .filter({ hasText: /server does not answer/i })
  await expect(toast).toBeVisible({ timeout: 30_000 })
  await toast.getByTestId('contacts-delete-unknown').click()
  await expect(row).toHaveCount(0, { timeout: 30_000 })
})

test('the Create page says a Matrix id nobody holds at its top, its other rows never frozen', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('nav-contacts').click()
  const nobody = `nobody-${String(Date.now())}`
  await screen.getByTestId('contacts-add').click()
  await screen.getByTestId('new-contact-id').fill(`@${nobody}:localhost`)
  await screen.getByTestId('new-contact-first-name').fill('Nobody')
  await screen.getByTestId('new-contact-save').click()
  await expect(
    screen.getByRole('status').filter({ hasText: /contact added/i })
  ).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('nav-chat').click()
  await screen.getByTestId('create-room').click()
  const hub = screen.getByTestId('create-hub')
  await hub.getByTestId('create-search').fill(nobody)
  await hub.getByTestId('create-contact').first().click()
  const error = hub.getByTestId('contact-open-error')
  await expect(error).toContainText(/no account answers/i, { timeout: 30_000 })
  // Nothing can be deleted there
  await expect(error).not.toContainText(/delete/i)
  // Under the header, above the search
  const errorBox = await error.boundingBox()
  const searchBox = await hub.getByTestId('create-search').boundingBox()
  expect(errorBox!.y).toBeLessThan(searchBox!.y)
  await expect(hub.getByTestId('create-contact').first()).toBeEnabled()
})

// QA audit (2026-10-23): a highlighted id stays on one line, « no match »
// waits for 2 letters and the answer of the directory, and the Contacts tab
// searched says « no match », never « no contacts »
test('a search of people highlights the id on one line and says « no match » only when nobody matches', async ({
  app,
  browser,
  screen
}) => {
  await bobInAliceAddressBook()
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-group').click()
  const search = screen.getByTestId('create-people-search')
  const noMatch = screen.getByText('No contact matches.')

  // One letter asks no directory: never « nobody »
  await search.fill('q')
  await expect(noMatch).toHaveCount(0)
  await search.fill('qzxwv')
  await expect(noMatch).toBeVisible({ timeout: 30_000 })

  // The id under the name, its match in the accent colour, on one line
  await search.fill('bob:loc')
  const bob = screen
    .getByTestId('create-people-option')
    .filter({ hasText: '@bob:localhost' })
  await expect(bob.first()).toBeVisible({ timeout: 30_000 })
  const id = bob.first().getByText('@bob:localhost', { exact: true })
  const mark = bob.first().getByTestId('highlight').first()
  const idBox = await id.boundingBox()
  const markBox = await mark.boundingBox()
  expect(Math.abs((idBox?.y ?? 0) - (markBox?.y ?? 99))).toBeLessThan(4)
  expect(idBox?.height ?? 99).toBeLessThan(2 * (markBox?.height ?? 0))

  await screen.getByTestId('nav-contacts').click()
  await screen.getByTestId('contacts-search').fill('qzxwv')
  await expect(screen.getByTestId('contacts')).toContainText(
    'No contact matches.'
  )
  await expect(screen.getByTestId('contacts')).not.toContainText(
    'No contacts yet.'
  )
})
