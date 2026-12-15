// The tabs of the info of a room, as the Flutter Twake Chat (D75): its
// members with « Add members », its media in a grid, its links with their
// preview.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { cssOf, openRoom, showRoomInfo, signIn } from './flows'
import { createDirectRoom, createRoom, createRoomAlone } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET'
}

test('a user adds members to a room from its info, checking them in a list', async ({
  app,
  browser,
  screen
}) => {
  const name = `Add members ${String(Date.now())}`
  await createRoomAlone(name, 'Who joins us?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  // Members first: each one with their Matrix id and their role
  const panel = screen.getByTestId('info-panel')
  await expect(panel.getByTestId('info-tab-members')).toHaveAttribute(
    'aria-selected',
    'true'
  )
  const alice = panel.getByTestId('member').filter({ hasText: 'alice' })
  await expect(alice).toContainText('@alice:localhost')
  await expect(alice).toContainText('Owner')

  // Tabs and members sit on the paper, apart from the grey info above (#19)
  const surfaces = await browser.evaluate(() => {
    const bg = (id: string): string | null => {
      const el = document.querySelector(`[data-testid="${id}"]`)
      return el ? getComputedStyle(el).backgroundColor : null
    }
    return { tabs: bg('info-tabs-surface'), hero: bg('detail-hero') }
  })
  expect(surfaces.tabs).not.toBeNull()
  expect(surfaces.tabs).not.toBe(surfaces.hero)
  // A short list: the paper goes down to the end of the pane, no grey
  // under it (D261)
  const gap = await browser.evaluate(() => {
    const surface = document.querySelector('[data-testid="info-tabs-surface"]')
    let scroller = surface?.parentElement ?? null
    while (scroller && getComputedStyle(scroller).overflowY !== 'auto') {
      scroller = scroller.parentElement
    }
    if (!surface || !scroller) return null
    return Math.round(
      scroller.getBoundingClientRect().bottom -
        surface.getBoundingClientRect().bottom
    )
  })
  expect(gap).not.toBeNull()
  expect(gap).toBeLessThanOrEqual(1)

  // « Add members »: nothing to add until someone is checked
  await panel.getByTestId('invite-member').click()
  const submit = screen.getByTestId('add-members-submit')
  await expect(submit).toBeDisabled()
  await screen.getByPlaceholder('Search contacts').fill('bob')
  const bob = screen
    .getByTestId('add-member-option')
    .filter({ hasText: '@bob' })
  await expect(bob).toBeVisible({ timeout: 30_000 })
  await expectNoAxeViolations(browser)
  await bob.click()
  await expect(bob).toBeChecked()
  await expect(submit).toBeEnabled()
  await submit.click()

  await expect(submit).toHaveCount(0)
  await expect(
    panel.getByTestId('member').filter({ hasText: '@bob:localhost' })
  ).toContainText('Invited', { timeout: 30_000 })

  // Every member opens their profile, e-mail known or not
  await panel
    .getByTestId('member')
    .filter({ hasText: '@bob:localhost' })
    .getByTestId('member-open')
    .click()
  const profile = screen.getByTestId('profile-panel')
  await expect(profile).toBeVisible()
  await expect(panel).toBeHidden()

  // Closed, the profile gives back the list as it was
  await profile.getByRole('button', { name: 'Close' }).click()
  await expect(profile).toHaveCount(0)
  await expect(panel.getByTestId('room-members')).toBeVisible()
})

test('a user finds the pictures of a room in a grid and opens one in the viewer', async ({
  app,
  browser,
  screen
}) => {
  const name = `Media grid ${String(Date.now())}`
  await createRoom(name, 'Here is the plan')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen
    .getByTestId('composer-file')
    .setInputFiles(new URL('../fixtures/photo.png', import.meta.url).pathname)
  await screen.getByTestId('composer-send').click()
  await expect(screen.getByTestId('image-preview')).toBeVisible({
    timeout: 30_000
  })

  await showRoomInfo({ screen })
  await screen.getByTestId('info-tab-media').click()
  const tile = screen.getByRole('button', { name: 'photo.png' })
  await expect(tile).toBeVisible()
  // The picture itself, decoded from the bytes of the server; its name is
  // that of the tile
  await expect
    .poll(
      () =>
        browser.evaluate(
          () =>
            document.querySelector<HTMLImageElement>(
              '[data-testid="media-tile"] img'
            )?.naturalWidth ?? 0
        ),
      { timeout: 30_000 }
    )
    .toBeGreaterThan(0)

  // A press shows the picture in the viewer, over the info
  await tile.click()
  const viewer = screen.getByTestId('image-viewer')
  await expect(viewer.getByRole('img', { name: 'photo.png' })).toBeVisible()
  await viewer.getByLabel('Close').click()
  await expect(viewer).toBeHidden()
  await expect(screen.getByTestId('info-panel')).toBeVisible()
})

test('a user reads the links of a room with their title and description', async ({
  app,
  browser,
  screen
}) => {
  const name = `Links tab ${String(Date.now())}`
  const page = 'https://example.org/twake'
  await createRoom(name, `Read ${page}`)
  // The client in the page: the routes of the page do not see the requests
  // of a shared worker (D19)
  await browser.addInitScript('delete window.SharedWorker')
  await browser.route('**/preview_url?**', route => {
    if (route.request.method === 'OPTIONS')
      return route.fulfill({ status: 204, headers: cors })
    return route.fulfill({
      status: 200,
      headers: cors,
      json: {
        'og:title': 'Twake Workplace',
        'og:description': 'The open source workplace.'
      }
    })
  })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await screen.getByTestId('info-tab-links').click()

  const row = screen.getByTestId('link-row')
  await expect(row).toContainText('Twake Workplace', { timeout: 30_000 })
  await expect(row).toContainText('The open source workplace.')
  await expect(row.getByRole('link', { name: page })).toHaveAttribute(
    'href',
    page
  )
})

test('the info of a direct message has no members tab', async ({
  app,
  browser,
  screen
}) => {
  const roomId = await createDirectRoom('hi')
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await showRoomInfo({ screen })

  // Between two people, what was shared, never the list of the two
  const panel = screen.getByTestId('info-panel')
  await expect(panel.getByTestId('info-tab-media')).toHaveAttribute(
    'aria-selected',
    'true',
    { timeout: 30_000 }
  )
  await expect(panel.getByTestId('info-tab-members')).toHaveCount(0)
  await expect(panel.getByTestId('invite-member')).toHaveCount(0)
})

test('the contact info lists the chats in common and shares the contact (workshop 2.5)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const shared = `Common ${stamp}`
  await createRoom(shared, `Together ${stamp}`)
  // A room of the two of them named after bob: a stray conversation with
  // him, as a second room with an assistant was, never listed (D357)
  await createRoom('Bob', `Stray ${stamp}`)
  const roomId = await createDirectRoom('hi')
  // A Web Share sheet, from the load: the app reads it as it draws the button
  await browser.addInitScript(() => {
    ;(window as unknown as { shared: unknown }).shared = null
    navigator.share = (data?: ShareData): Promise<void> => {
      ;(window as unknown as { shared: unknown }).shared = data
      return Promise.resolve()
    }
  })
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await showRoomInfo({ screen })

  const panel = screen.getByTestId('info-panel')
  // The room of alice and bob is listed; the direct one and the stray one
  // are not; a press opens it
  const row = panel.getByTestId('shared-chat').filter({ hasText: shared })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await expect(
    panel.getByTestId('shared-chat').filter({ hasText: 'Bob' })
  ).toHaveCount(0)

  // The Web Share sheet gets the matrix.to link of the person
  await panel.getByTestId('share-contact').click()
  await expect
    .poll(() =>
      browser.evaluate(
        () =>
          (window as unknown as { shared: { url: string } | null }).shared?.url
      )
    )
    .toBe('https://matrix.to/#/%40bob%3Alocalhost')

  await row.click()
  await expect(screen.getByTestId('timeline')).toContainText(
    `Together ${stamp}`,
    {
      timeout: 30_000
    }
  )
})

test('a name of a thousand characters from another client is cut, and the profile gives the owner a role select (D727)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  // Longer than the 100 characters the app takes (D351): an older room
  const long =
    `Long ${stamp} ${'Lorem ipsum dolor sit amet '.repeat(40)}`.trimEnd()
  const roomId = await createRoom(long, `Together ${stamp}`)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(`/rooms/${encodeURIComponent(roomId)}?user=%40bob%3Alocalhost`)
  const profile = screen.getByTestId('profile-panel')
  await expect(profile).toBeVisible({ timeout: 30_000 })
  // Alice owns the group: Bob's role is a menu in his profile (D727)
  await expect(profile.getByTestId('role-select')).toBeVisible({
    timeout: 30_000
  })

  // One line, cut by an ellipsis, the whole name on hover
  const row = profile
    .getByTestId('shared-chat')
    .filter({ hasText: `Long ${stamp}` })
  await expect(row).toBeVisible({ timeout: 30_000 })
  expect(
    await cssOf(
      { browser },
      `[data-testid="shared-chat"] [title="${long}"]`,
      'text-overflow'
    )
  ).toBe('ellipsis')
  expect((await row.boundingBox())?.height ?? 0).toBeLessThan(64)

  // The name of the room info stops at three lines
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await showRoomInfo({ screen })
  const title = screen
    .getByTestId('info-panel')
    .getByRole('heading', { level: 2 })
    .filter({ hasText: `Long ${stamp}` })
  await expect(title).toBeVisible()
  expect(
    await cssOf(
      { browser },
      '[data-testid="info-panel"] h2',
      '-webkit-line-clamp'
    )
  ).toBe('3')
  const box = await title.boundingBox()
  expect(box?.height ?? 0).toBeLessThan(160)
})

test('the info of a direct message is a Contact info page: tiles, copy buttons, Block user', async ({
  app,
  browser,
  screen
}) => {
  const roomId = await createDirectRoom('hi')
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await showRoomInfo({ screen })

  const panel = screen.getByTestId('info-panel')
  await expect(
    panel.getByRole('heading', { level: 1, name: 'Contact info' })
  ).toBeVisible({ timeout: 30_000 })
  // Beside the conversation three tiles: Video, Search, More (D188, D225)
  // The tiles of the person, as in the profile of an author (one person card)
  await expect(panel.getByTestId('profile-message')).toHaveCount(0)
  for (const [id, label] of [
    ['profile-video', 'Video'],
    ['profile-search', 'Search'],
    ['profile-more', 'More']
  ]) {
    await expect(panel.getByTestId(id)).toHaveText(label)
  }

  // The card: the Matrix id of the other person, with its copy button
  await expect(panel).toContainText('@bob:localhost', { timeout: 30_000 })
  await expect(panel.getByTestId('copy-username')).toBeVisible()
  // One name per field
  await expect(panel.getByTestId('copy-username')).toHaveAccessibleName(
    'Copy username'
  )
  await panel.getByTestId('copy-username').click()
  // Neither deleted nor left from here (workshop 2.4): the chat list does it
  await expect(panel.getByTestId('delete-chat')).toHaveCount(0)
  await expect(panel.getByTestId('leave-room')).toHaveCount(0)
  // Shared with the sheet of the system or copied
  await expect(panel.getByTestId('share-contact')).toBeVisible()

  // « Block user » asks first; cancelled here, as it would hide bob from
  // every other test
  await panel.getByTestId('block-user').click()
  await expect(screen.getByTestId('confirm')).toBeVisible()
  await screen
    .getByRole('dialog')
    .getByRole('button', { name: 'Close' })
    .click()
  await expect(screen.getByTestId('confirm')).toHaveCount(0)

  // Shown alone, on a phone, « Message » goes back to the conversation,
  // on its composer
  await browser.setViewport({ width: 390, height: 844 })
  await panel.getByTestId('profile-message').click()
  await expect(panel).toHaveCount(0)
  await expect(screen.getByTestId('composer-input')).toBeFocused()
})

test('a user saves a file of a room from its info, which says who sent it and when', async ({
  app,
  browser,
  screen
}) => {
  const name = `Files ${String(Date.now())}`
  await createRoom(name, 'Here are the notes')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen
    .getByTestId('composer-file')
    .setInputFiles(new URL('../fixtures/notes.txt', import.meta.url).pathname)
  await screen.getByTestId('composer-send').click()
  // The chip says the size of the file too
  await expect(screen.getByTestId('timeline')).toContainText(
    'notes.txt · 22 bytes',
    { timeout: 30_000 }
  )

  await showRoomInfo({ screen })
  await screen.getByTestId('info-tab-files').click()
  const file = screen.getByTestId('shared-file')
  // A file name is no name: kept as it is, not capitalised (D209, #696)
  await expect(file).toContainText('notes.txt', { timeout: 30_000 })
  const today = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit'
  }).format(Date.now())
  // Her name, which another test may have changed (D239)
  await expect(file).toContainText(/alice[^·]* · 22 bytes/i)
  // The date above a download button
  await expect(screen.getByTestId('shared-file-download')).toBeVisible()
  await expect(screen.getByTestId('shared-files')).toContainText(today)

  // Nothing of the info runs past the page, which would scroll under the bar
  expect(
    await browser.evaluate(() => {
      const main = document.querySelector('main')
      return (main?.scrollHeight ?? 0) - (main?.clientHeight ?? 0)
    })
  ).toBe(0)

  // A press saves it under its name
  await browser.evaluate(() => {
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      document.body.dataset.saved = this.download
    }
  })
  await file.click()
  await expect
    .poll(() => browser.evaluate(() => document.body.dataset.saved), {
      timeout: 30_000
    })
    .toBe('notes.txt')
})

test('a user copies the link of a room from the menu of its info', async ({
  app,
  browser,
  screen
}) => {
  const name = `Share ${String(Date.now())}`
  await createRoom(name, 'share me')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await screen.getByTestId('info-more').click({ timeout: 30_000 })
  await screen.getByTestId('share-room-link').click()
  // Copied, or told so where the browser refuses the clipboard
  await expect(screen.getByTestId('room-report-notice')).toContainText(
    /Link copied|refused to copy the link/,
    { timeout: 30_000 }
  )
})

// Every group shares a link, an alias or not: by its id, through the own
// server (a room version 12 id names no server); invite only, it says so
test('the info of a group without an alias shares a link to it by its id', async ({
  app,
  browser,
  screen
}) => {
  const name = `No alias ${String(Date.now())}`
  // No alias, invite only
  await createRoom(name, 'link me')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  const info = screen.getByTestId('info-panel')
  await expect(info.getByTestId('share-link')).toHaveText(
    /^https?:\/\/[^/]+\/rooms\/[^?]+\?via=localhost$/,
    { timeout: 30_000 }
  )
  // On one line (D864): the whole address is its title, beside the ellipsis
  const address = (await info.getByTestId('share-link').textContent()) ?? ''
  await expect(info.getByTestId('share-link')).toHaveAttribute('title', address)
  // The note stays under the link, apart from it
  await expect(info.getByTestId('share-link-invite-only')).toHaveText(
    'Invitation only'
  )
})

// Clément, 2026-11-09 (D646): the hover and the press of the title of a room
// cover its avatar, its name and its subtitle, not the whole row up to the
// buttons, and stay clear of the bottom border of the header
test('the title of a room opens its info from the name alone, not from the blank beside it', async ({
  app,
  browser,
  screen
}) => {
  const name = `Hdr ${String(Date.now())}`
  await createRoom(name, 'A short name, a wide header')
  await signIn({ app, browser, screen })
  // Compact: the header is 48 px, as tall as an icon button
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('density-compact').click()
  await screen.getByTestId('nav-chat').click()
  await openRoom({ screen }, name)
  await expect(
    screen.getByRole('main').getByTestId('pane-title-button')
  ).toBeVisible({ timeout: 30_000 })

  const zone = (): Promise<{
    blankHitsTitle: boolean
    gapBelow: number
    gapAbove: number
  }> =>
    browser.evaluate(() => {
      const header = document.querySelector<HTMLElement>(
        'main [data-testid="pane-header"]'
      )
      const title = header?.querySelector<HTMLElement>(
        '[data-testid="pane-title-button"]'
      )
      if (!header || !title) throw new Error('no header with a title')
      const box = header.getBoundingClientRect()
      const subtitle = header.querySelector('[data-testid="pane-subtitle"]')
      const textEnd = Math.max(
        title.getBoundingClientRect().right,
        subtitle?.getBoundingClientRect().right ?? 0
      )
      // The first button of the header past the name: its actions
      const actionsStart = Math.min(
        ...[...header.querySelectorAll('button')]
          .filter(button => button !== title)
          .map(button => button.getBoundingClientRect().left)
          .filter(left => left > textEnd)
      )
      if (!Number.isFinite(actionsStart))
        throw new Error('no button right of the title')
      // The blank between the name and the actions, at mid height
      const hit = document.elementFromPoint(
        (textEnd + actionsStart) / 2,
        box.top + box.height / 2
      )
      // What the press of the title covers: its positioned box
      const area = (title.offsetParent ?? title).getBoundingClientRect()
      const borderBottom = parseFloat(
        getComputedStyle(header).borderBottomWidth
      )
      return {
        blankHitsTitle: hit === title || title.contains(hit),
        gapBelow: box.bottom - borderBottom - area.bottom,
        gapAbove: area.top - box.top
      }
    })
  const measured = await zone()
  expect(measured.blankHitsTitle).toBe(false)
  expect(measured.gapBelow).toBeGreaterThan(0)
  expect(measured.gapAbove).toBeGreaterThan(0)

  // The name still opens the info
  await screen.getByRole('main').getByTestId('pane-title-button').click()
  await expect(screen.getByTestId('info-panel')).toBeVisible({
    timeout: 30_000
  })

  // Back to the default for the tests that follow in this browser
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('density-comfortable').click()
})

test('a member who cannot change who may join still reads it under the member count', async ({
  app,
  browser,
  screen
}) => {
  const name = `Access line ${String(Date.now())}`
  // Alice owns it, bob joined at level 0: he may not set the join rule
  await createRoom(name, 'Who may join?')
  await signIn({ app, browser, screen }, 'bob')
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  const hero = screen.getByTestId('info-panel').getByTestId('detail-hero')
  await expect(hero).toContainText('2 members', { timeout: 30_000 })
  await expect(hero).toContainText('Private · Invite only')
})

test('the info of a direct message shows no access line', async ({
  app,
  browser,
  screen
}) => {
  const roomId = await createDirectRoom('hi')
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await showRoomInfo({ screen })

  const panel = screen.getByTestId('info-panel')
  await expect(panel.getByTestId('info-tab-media')).toHaveAttribute(
    'aria-selected',
    'true',
    { timeout: 30_000 }
  )
  await expect(panel).not.toContainText('Private ·')
})

test('a click on the blank of the header of a room does not open its info (D741)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Blank ${String(Date.now())}`
  await createRoom(name, 'A short name, a wide header')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(
    screen.getByRole('main').getByTestId('pane-title-button')
  ).toBeVisible({ timeout: 30_000 })

  // The blank between the name (or its subtitle) and the first action
  const blank = await browser.evaluate(() => {
    const header = document.querySelector<HTMLElement>(
      'main [data-testid="pane-header"]'
    )
    const title = header?.querySelector<HTMLElement>(
      '[data-testid="pane-title-button"]'
    )
    if (!header || !title) throw new Error('no header with a title')
    const subtitle = header.querySelector('[data-testid="pane-subtitle"]')
    const textEnd = Math.max(
      title.getBoundingClientRect().right,
      subtitle?.getBoundingClientRect().right ?? 0
    )
    const actionsStart = Math.min(
      ...[...header.querySelectorAll('button')]
        .filter(button => button !== title)
        .map(button => button.getBoundingClientRect().left)
        .filter(left => left > textEnd)
    )
    if (!Number.isFinite(actionsStart))
      throw new Error('no button right of the title')
    const box = header.getBoundingClientRect()
    return { x: (textEnd + actionsStart) / 2, y: box.top + box.height / 2 }
  })
  await browser.mouse.click(blank.x, blank.y)
  // The click is handled and nothing opened: wait on the page, not the clock
  await expect(screen.getByTestId('composer-input')).toBeVisible()
  await expect(screen.getByTestId('info-panel')).toHaveCount(0)

  // The name alone still opens it
  await screen.getByRole('main').getByTestId('pane-title-button').click()
  await expect(screen.getByTestId('info-panel')).toBeVisible({
    timeout: 30_000
  })
})
