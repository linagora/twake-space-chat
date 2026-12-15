// Moderating the members of a room as the Flutter Twake Chat: read-only
// members, the roles from the permissions, and ownership from « Edit ».
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import {
  openRoom,
  openRoomEdit,
  showRoomInfo,
  signIn,
  type Fixtures
} from './flows'
import {
  bobBansAlice,
  bobKicksAlice,
  bobRoomAliceJoined,
  bobRoomAliceReadOnly,
  createRoom
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

/** Bob becomes moderator from « Add » of « Assign roles », already open. */
async function makeBobModerator({
  screen
}: Pick<Fixtures, 'screen'>): Promise<void> {
  await screen.getByTestId('permissions-add').click()
  const dialog = screen.getByTestId('assign-roles')
  await dialog
    .getByTestId('assign-option')
    .filter({ hasText: /bob/i })
    .click({ timeout: 30_000 })
  await dialog.getByTestId('assign-next').click()
  await screen.getByTestId('assign-moderator').check()
  await dialog.getByTestId('assign-done').click()
  await expect(dialog).toHaveCount(0, { timeout: 30_000 })
}

test('the members list holds no menu on a member, whatever the rights of the owner', async ({
  app,
  browser,
  screen
}) => {
  const name = `No menu ${String(Date.now())}`
  await createRoom(name, 'Hello', [], { roomVersion: '10' })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  const panel = screen.getByTestId('info-panel')
  await expect(
    panel.getByTestId('member').filter({ hasText: '@bob:localhost' })
  ).toBeVisible({ timeout: 30_000 })
  await expect(panel.getByTestId('member-menu')).toHaveCount(0)
})

test('the creator of a room v12 makes a member moderator from the permissions, never from the members list', async ({
  app,
  browser,
  screen
}) => {
  const name = `Role ${String(Date.now())}`
  await createRoom(name, 'Hello', [], { roomVersion: '12' })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  // The members list holds no action on roles
  const panel = screen.getByTestId('info-panel')
  const listed = panel
    .getByTestId('member')
    .filter({ hasText: '@bob:localhost' })
  await expect(listed).toBeVisible()
  await expect(listed.getByTestId('member-menu')).toHaveCount(0)
  await expect(screen.getByTestId('member-make-moderator')).toHaveCount(0)
  await expect(screen.getByTestId('member-read-only')).toHaveCount(0)

  // « Assign roles » lists and counts the Owners, Admins and Moderators
  // only (D421): Bob, a member, is not there until he gets a role
  await openRoomEdit({ screen })
  await expect(screen.getByTestId('edit-assign-roles')).toContainText('1', {
    timeout: 30_000
  })
  await screen.getByTestId('edit-assign-roles').click()
  const bob = screen
    .getByTestId('permission-row')
    .filter({ hasText: '@bob:localhost' })
  await expect(
    screen.getByTestId('permission-row').filter({ hasText: '@alice:localhost' })
  ).toBeVisible({ timeout: 30_000 })
  await expect(bob).toHaveCount(0)
  await makeBobModerator({ screen })
  await expect(bob).toContainText('Moderator', { timeout: 30_000 })
  await bob.getByTestId('role-select').click()
  await screen.getByTestId('role-member').click()
  await expect(bob).toHaveCount(0, { timeout: 30_000 })
})

test('« Assign roles » picks members, then a role whose rights are the room thresholds', async ({
  app,
  browser,
  screen
}) => {
  const name = `Assign ${String(Date.now())}`
  await createRoom(name, 'Hello', [], { roomVersion: '12' })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await openRoomEdit({ screen }, { toPermissions: true })

  // Library Twake button: a real button with its icon and label
  await expect(
    screen.getByRole('button', { name: 'Add Admins/moderators' })
  ).toBeVisible()
  await screen.getByTestId('permissions-add').click()
  const dialog = screen.getByTestId('assign-roles')
  // The members are listed at once, before anything is typed
  // Bob, the member whose role can change (the owner is listed, greyed)
  const member = dialog.getByTestId('assign-option').filter({ hasText: /bob/i })
  await expect(member).toBeVisible({ timeout: 30_000 })
  // Those whose role cannot change are listed too, greyed with their role
  await expect(
    dialog.getByTestId('assign-option').filter({ hasText: 'Owner' }).first()
  ).toBeDisabled()
  // The search stays in view when the list scrolls
  const searchBox = await dialog.getByTestId('assign-search').boundingBox()
  const height = await browser.evaluate(() => window.innerHeight)
  expect(searchBox !== null && searchBox.y >= 0 && searchBox.y < height).toBe(
    true
  )
  // Flush under the header: scrolled to the end, the top edge of the list
  // shows the search block, never a row through the padding above it
  expect(
    await browser.evaluate(() => {
      const input = document.querySelector(
        '[data-testid="assign-roles"] [data-testid="assign-search"]'
      )
      if (!input) return false
      const scroller = input.closest('.MuiDialogContent-root')
      const sticky = [...document.querySelectorAll('*')].find(
        element =>
          getComputedStyle(element).position === 'sticky' &&
          element.contains(input)
      )
      if (!scroller || !sticky) return false
      scroller.scrollTop = scroller.scrollHeight
      const edge = scroller.getBoundingClientRect()
      const field = input.getBoundingClientRect()
      const hit = document.elementFromPoint(
        field.left + field.width / 2,
        edge.top + 2
      )
      return hit !== null && sticky.contains(hit)
    })
  ).toBe(true)
  await member.click()
  await expect(member).toBeChecked()
  // A ticked row shows the selected state, the tick stays
  await expect(browser).toHaveClass(member, /Mui-selected/)
  // Bob shows in the footer, over « Next (1) »
  await expect(
    dialog.getByTestId('assign-footer').getByTestId('assign-picked-person')
  ).toHaveCount(1)
  await expect(dialog.getByTestId('assign-next')).toHaveText('Next (1)')
  await dialog.getByTestId('assign-next').click()
  await screen.getByTestId('assign-moderator').check()
  await dialog
    .getByRole('button', { name: 'What the role Moderator can do' })
    .click()
  await expect(
    dialog.getByRole('switch', { name: 'Remove a member' })
  ).toBeChecked()
  await dialog.getByTestId('assign-done').click()
  await expect(dialog).toHaveCount(0, { timeout: 30_000 })
  await expect(
    screen.getByTestId('permission-row').filter({ hasText: '@bob:localhost' })
  ).toContainText('Moderator', { timeout: 30_000 })
})

test('a delete button shows on a member row on hover and removes them after a confirmation', async ({
  app,
  browser,
  screen
}) => {
  const name = `Hover remove ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  const panel = screen.getByTestId('info-panel')
  const bob = panel.getByTestId('member').filter({ hasText: '@bob:localhost' })
  const opacity = (): Promise<string> =>
    browser.evaluate(() => {
      const row = [...document.querySelectorAll('[data-testid="member"]')].find(
        each => each.textContent.includes('@bob:localhost')
      )
      const remove = row?.querySelector('[data-testid="member-remove"]')
      return remove?.parentElement
        ? getComputedStyle(remove.parentElement).opacity
        : 'missing'
    })
  await bob.hover()
  await expect.poll(opacity).toBe('1')
  await bob.getByTestId('member-remove').click()
  await screen.getByTestId('confirm').click()
  await expect(bob).toHaveCount(0, { timeout: 30_000 })
})

test('a member removed from the room they read no longer sees it', async ({
  app,
  browser,
  screen
}) => {
  const name = `Removed ${String(Date.now())}`
  const roomId = await bobRoomAliceJoined(name)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })

  await bobKicksAlice(roomId)

  // Gone from the list, and from the screen: no message, nothing to write in
  await expect(screen.getByTestId('room-unavailable')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('message')).toHaveCount(0)
  await expect(screen.getByTestId('composer-input')).toHaveCount(0)
  await expect(screen.getByTestId('cannot-post')).toHaveCount(0)
  await expect(
    screen.getByTestId('room-row').filter({ hasText: name })
  ).toHaveCount(0)
})

test('the info of a room the user was removed from says so', async ({
  app,
  browser,
  screen
}) => {
  const name = `Removed info ${String(Date.now())}`
  const roomId = await bobRoomAliceJoined(name)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  const panel = screen.getByTestId('info-panel')
  await expect(panel.getByTestId('info-tab-members')).toBeVisible({
    timeout: 30_000
  })

  await bobKicksAlice(roomId)

  await expect(panel).toContainText('you are not in it', { timeout: 30_000 })
  await expect(panel.getByTestId('info-tab-members')).toHaveCount(0)
})

test('a member banned while the room is open is told so, and not offered to join', async ({
  app,
  browser,
  screen
}) => {
  const name = `Banned ${String(Date.now())}`
  const roomId = await bobRoomAliceJoined(name)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })

  await bobBansAlice(roomId, 'Off topic')

  const banned = screen.getByTestId('room-banned')
  await expect(banned).toContainText('banned you from this room', {
    timeout: 30_000
  })
  await expect(banned).toContainText('Reason: Off topic')
  // The name of the room, not a wait; nothing to join
  await expect(screen.getByRole('heading', { name })).toBeVisible()
  await expect(screen.getByTestId('room-unavailable')).toHaveCount(0)
  await expect(screen.getByRole('button', { name: 'Try to join' })).toHaveCount(
    0
  )
})

test('an empty room does not invite a read-only member to write', async ({
  app,
  browser,
  screen
}) => {
  const name = `Read only empty ${String(Date.now())}`
  await bobRoomAliceReadOnly(name)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await expect(screen.getByTestId('cannot-post')).toBeVisible({
    timeout: 30_000
  })
  // About her alone: the room itself is not moderators-only
  // The composer stays, disabled, its hint saying why
  await expect(
    screen.getByTestId('cannot-post').getByTestId('composer-input')
  ).toHaveAttribute(
    'aria-placeholder',
    'You can read this conversation but not post in it.'
  )
  const empty = screen.getByTestId('empty-conversation')
  await expect(empty).toContainText('No message yet')
  await expect(empty).not.toContainText('Send a message')
  await expect(screen.getByTestId('composer-input')).toBeDisabled()
})

test('the info of a room where the user cannot post offers no Video tile, and offers it where they can', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const readOnly = `No video ${stamp}`
  const writable = `Video ${stamp}`
  await bobRoomAliceReadOnly(readOnly)
  await bobRoomAliceJoined(writable)
  await signIn({ app, browser, screen })

  await openRoom({ screen }, readOnly)
  await expect(screen.getByTestId('cannot-post')).toBeVisible({
    timeout: 30_000
  })
  await showRoomInfo({ screen })
  await expect(screen.getByTestId('info-search')).toBeVisible()
  await expect(screen.getByTestId('info-video')).toHaveCount(0)

  await openRoom({ screen }, writable)
  await expect(screen.getByTestId('cannot-post')).toHaveCount(0)
  await expect(screen.getByTestId('info-video')).toBeVisible({
    timeout: 30_000
  })
})

test('« Admin » asks first, and says what it does in the room', async ({
  app,
  browser,
  screen
}) => {
  const name = `Make admin ${String(Date.now())}`
  await createRoom(name, 'Hello', [], { roomVersion: '12' })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await openRoomEdit({ screen }, { toPermissions: true })
  await makeBobModerator({ screen })

  const bob = screen
    .getByTestId('permission-row')
    .filter({ hasText: '@bob:localhost' })
  await bob.getByTestId('role-select').click()
  await screen.getByTestId('role-admin').click()
  // Alice created the room (v12): she keeps the upper hand
  const dialog = screen.getByRole('dialog')
  await expect(dialog).toContainText('you keep the upper hand')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(bob).not.toContainText('Admin')

  await bob.getByTestId('role-select').click()
  await screen.getByTestId('role-admin').click()
  await screen.getByTestId('confirm').click()
  await expect(bob).toContainText('Admin', { timeout: 30_000 })
})

test('the owner of a room below v12 makes a member Admin at 80 after a confirmation, and demotes them (D706)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Admin 80 ${String(Date.now())}`
  await createRoom(name, 'Hello', [], { roomVersion: '10' })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await openRoomEdit({ screen }, { toPermissions: true })
  await makeBobModerator({ screen })

  const bob = screen
    .getByTestId('permission-row')
    .filter({ hasText: '@bob:localhost' })
  await bob.getByTestId('role-select').click()
  await screen.getByTestId('role-admin').click()
  // Alice is the sole owner (below v12): the dialog says what the admin
  // cannot do, and that she keeps the upper hand
  const dialog = screen.getByRole('dialog')
  await expect(dialog).toContainText('but not its power levels or encryption')
  await expect(dialog).toContainText('keep the upper hand')
  await expect(dialog).not.toContainText('same rights as you')
  await screen.getByTestId('confirm').click()
  await expect(bob).toContainText('Admin', { timeout: 30_000 })
  // The owner stays Owner, and Bob's role is still a menu: she can demote him
  await expect(
    screen.getByTestId('permission-row').filter({ hasText: '@alice:localhost' })
  ).toContainText('Owner')
  await bob.getByTestId('role-select').click()
  await screen.getByTestId('role-moderator').click()
  await expect(bob).toContainText('Moderator', { timeout: 30_000 })
  await expect(bob).not.toContainText('Admin')
})

test('without the bans switch of the well-known, the members hold no ban and no banned section (D252)', async ({
  app,
  browser,
  screen
}) => {
  const name = `No bans ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  const panel = screen.getByTestId('info-panel')
  const bob = panel.getByTestId('member').filter({ hasText: '@bob:localhost' })
  await expect(bob).toBeVisible({ timeout: 30_000 })
  await bob.hover()
  await expect(bob.getByTestId('member-remove')).toBeVisible()
  await expect(bob.getByTestId('member-ban')).toHaveCount(0)
  await expect(panel.getByTestId('banned-members')).toHaveCount(0)
  // ponytail: the hover card of twake-mui 16 has an unnamed close button,
  // named from 18.3: closed before the check of the page
  await browser.keyboard.press('Escape')
  await expect(screen.getByRole('button', { name: 'Copy email' })).toHaveCount(
    0
  )
})

test('with the bans switch of the well-known, an owner bans a member after a confirmation and lifts the ban (D252)', async ({
  app,
  browser,
  screen
}) => {
  const wellKnown = (await (
    await fetch('http://127.0.0.1:8008/.well-known/matrix/client')
  ).json()) as Record<string, Record<string, unknown>>
  await browser.route(
    'http://127.0.0.1:8008/.well-known/matrix/client',
    route =>
      route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*' },
        json: {
          ...wellKnown,
          'app.twake.chat': {
            ...wellKnown['app.twake.chat'],
            enable_bans: true
          }
        }
      })
  )
  const name = `Bans ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  const panel = screen.getByTestId('info-panel')
  const bob = panel.getByTestId('member').filter({ hasText: '@bob:localhost' })
  await expect(bob).toBeVisible({ timeout: 30_000 })
  await bob.hover()
  // The hover card of the person, over the row, closes first
  await browser.keyboard.press('Escape')
  await expect(screen.getByRole('button', { name: 'Copy email' })).toHaveCount(
    0
  )
  await bob.getByTestId('member-ban').click()
  // No reason asked
  await expect(screen.getByRole('textbox')).toHaveCount(0)
  await screen.getByTestId('confirm').click()
  await expect(bob).toHaveCount(0, { timeout: 30_000 })
  const banned = panel
    .getByTestId('banned-member')
    .filter({ hasText: '@bob:localhost' })
  await expect(banned).toBeVisible({ timeout: 30_000 })
  await banned.getByRole('button', { name: /^Unban/ }).click()
  await expect(banned).toHaveCount(0, { timeout: 30_000 })

  await browser.unroute('http://127.0.0.1:8008/.well-known/matrix/client')
})

test('the owner of a room below v12 hands it over from « Edit » (D95, D346)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Transfer ${String(Date.now())}`
  await createRoom(name, 'Hello', [], { roomVersion: '10' })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await openRoomEdit({ screen })

  await screen.getByTestId('edit-ownership').click()
  const dialog = screen.getByTestId('ownership-dialog')
  await expect(dialog).toContainText('Transfer ownership')
  await dialog
    .getByTestId('ownership-option')
    .filter({ hasText: '@bob:localhost' })
    .click()
  await dialog.getByTestId('ownership-next').click()
  await expect(screen.getByRole('dialog')).toContainText('You become an admin')
  await screen.getByTestId('confirm').click()

  // Alice is an admin now: nothing left to hand over
  await expect(screen.getByTestId('edit-ownership')).toHaveCount(0, {
    timeout: 30_000
  })
  await screen.getByTestId('edit-room-back').click()
  const panel = screen.getByTestId('info-panel')
  await expect(
    panel.getByTestId('member').filter({ hasText: '@bob:localhost' })
  ).toContainText('Owner', { timeout: 30_000 })
  await expect(
    panel.getByTestId('member').filter({ hasText: '@alice:localhost' })
  ).toContainText('Admin', { timeout: 30_000 })
  // D680: the former owner reads Admin, never Moderator, and Bob stays the
  // sole Owner
  await expect(
    panel.getByTestId('member').filter({ hasText: '@alice:localhost' })
  ).not.toContainText('Moderator')
  await expect(
    panel.getByTestId('member').filter({ hasText: 'Owner' })
  ).toHaveCount(1)
})

test('the ownership dialog of a room with only its creator says nobody else can take it', async ({
  app,
  browser,
  screen
}) => {
  const name = `Alone ${String(Date.now())}`
  await createRoom(name, 'Hello', [])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await openRoomEdit({ screen })

  await screen.getByTestId('edit-ownership').click()
  await expect(screen.getByTestId('ownership-dialog')).toContainText(
    'No other members to choose from'
  )
})

test('the creator of a room v12 adds an owner from « Edit », as ownership cannot move there (D346)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Add owner ${String(Date.now())}`
  await createRoom(name, 'Hello', [], { roomVersion: '12' })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await openRoomEdit({ screen })

  const row = screen.getByTestId('edit-ownership')
  await expect(row).toContainText('Add an owner')
  await expect(row).toContainText('cannot be handed over')
  await row.click()
  const dialog = screen.getByTestId('ownership-dialog')
  await dialog
    .getByTestId('ownership-option')
    .filter({ hasText: '@bob:localhost' })
    .click()
  await dialog.getByTestId('ownership-next').click()
  await expect(screen.getByRole('dialog')).toContainText(
    'you keep the upper hand'
  )
  await screen.getByTestId('confirm').click()

  await screen.getByTestId('edit-assign-roles').click()
  await expect(
    screen.getByTestId('permission-row').filter({ hasText: '@bob:localhost' })
  ).toContainText('Admin', { timeout: 30_000 })
})

test('Assign roles: one line between the two roles, none after the last, and even margins', async ({
  app,
  browser,
  screen
}) => {
  const name = `Roles layout ${String(Date.now())}`
  await createRoom(name, 'Hello', [], { roomVersion: '10' })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await openRoomEdit({ screen }, { toPermissions: true })
  await screen.getByTestId('permissions-add').click()
  const dialog = screen.getByTestId('assign-roles')
  await dialog.getByTestId('assign-option').first().click({ timeout: 30_000 })
  await dialog.getByTestId('assign-next').click()
  await expect(screen.getByTestId('assign-admin')).toBeVisible()

  // Measured on screen, on a desktop viewport (wider than 900 px): the gaps
  // between the content area of the dialog and what it holds are 32 px
  const gaps = await browser.evaluate(() => {
    const content = document.querySelector(
      '[data-testid="assign-roles"] .MuiDialogContent-root'
    )
    const chip = content?.querySelector('.MuiChip-root')
    const body = content?.querySelector('[data-testid="assign-roles-body"]')
    const roles = [
      ...(content?.querySelectorAll('[data-testid^="assign-"]') ?? [])
    ].filter(node =>
      /^assign-(moderator|admin)$/.test(node.getAttribute('data-testid') ?? '')
    )
    const last = roles[roles.length - 1]
    if (!content || !chip || !last || !body) return null
    const area = content.getBoundingClientRect()
    const first = chip.getBoundingClientRect()
    // The row of the last role: up to the line under it, if any
    const row = last.closest('.MuiBox-root, div')?.getBoundingClientRect()
    return {
      separators: document.querySelectorAll('[data-testid="assign-roles"] hr')
        .length,
      // The 32 px margin is the one of the body; the chips sit inside it
      left: body.getBoundingClientRect().left - area.left,
      top: first.top - area.top,
      bottom: area.bottom - (row?.bottom ?? 0)
    }
  })
  expect(gaps).not.toBeNull()
  // Moderator and admin: a line between them only
  expect(gaps?.separators).toBe(1)
  expect(gaps?.left).toBeGreaterThanOrEqual(31)
  expect(gaps?.left).toBeLessThanOrEqual(33)
  expect(gaps?.top).toBeGreaterThanOrEqual(31)
  expect(gaps?.top).toBeLessThanOrEqual(33)
  expect(gaps?.bottom).toBeGreaterThanOrEqual(31)
  expect(gaps?.bottom).toBeLessThanOrEqual(33)
})

test('Assign roles: the chips start where « Select role » does, and a role has air around it', async ({
  app,
  browser,
  screen
}) => {
  const name = `Roles insets ${String(Date.now())}`
  await createRoom(name, 'Hello', [], { roomVersion: '10' })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await openRoomEdit({ screen }, { toPermissions: true })
  await screen.getByTestId('permissions-add').click()
  const dialog = screen.getByTestId('assign-roles')
  await dialog.getByTestId('assign-option').first().click({ timeout: 30_000 })
  await dialog.getByTestId('assign-next').click()
  await expect(screen.getByTestId('assign-admin')).toBeVisible()

  const layout = await browser.evaluate(() => {
    const root = document.querySelector('[data-testid="assign-roles"]')
    const chip = root?.querySelector('.MuiChip-root')
    const label = [...(root?.querySelectorAll('*') ?? [])].find(
      node => node.children.length === 0 && node.textContent === 'Select role'
    )
    const divider = root?.querySelector('hr')
    const rows = [
      ...(root?.querySelectorAll('[data-testid="assign-role-row"]') ?? [])
    ]
    const help = rows[0]?.querySelector('.MuiTypography-body2')
    if (!chip || !label || !divider || !help) return null
    // Left edge of the text of the label, with its own padding
    const range = document.createRange()
    range.selectNodeContents(label)
    return {
      chipLeft: chip.getBoundingClientRect().left,
      labelLeft: range.getBoundingClientRect().left,
      helpToDivider:
        divider.getBoundingClientRect().top -
        help.getBoundingClientRect().bottom
    }
  })
  expect(layout).not.toBeNull()
  expect(
    Math.abs((layout?.chipLeft ?? 0) - (layout?.labelLeft ?? 99))
  ).toBeLessThanOrEqual(1)
  expect(layout?.helpToDivider).toBeGreaterThanOrEqual(8)
})

test('an admin changes the role of a member from his profile, and « Permissions » follows (D727)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Profile role ${String(Date.now())}`
  const roomId = await createRoom(name, 'Hello', [], { roomVersion: '12' })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await app.open(`/rooms/${encodeURIComponent(roomId)}?user=%40bob%3Alocalhost`)
  const profile = screen.getByTestId('profile-panel')
  await expect(profile).toBeVisible({ timeout: 30_000 })

  // The « Role » row is the menu of « Permissions »
  await profile.getByTestId('role-select').click({ timeout: 30_000 })
  await screen.getByTestId('role-moderator').click()
  await expect(profile.getByTestId('role-select')).toContainText('Moderator', {
    timeout: 30_000
  })

  await showRoomInfo({ screen })
  await openRoomEdit({ screen }, { toPermissions: true })
  await expect(
    screen.getByTestId('permission-row').filter({ hasText: '@bob:localhost' })
  ).toContainText('Moderator', { timeout: 30_000 })
})

test('a member without the right to assign roles sees the role of another in a profile as a text (D727)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Profile role text ${String(Date.now())}`
  const roomId = await bobRoomAliceJoined(name)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await app.open(`/rooms/${encodeURIComponent(roomId)}?user=%40bob%3Alocalhost`)
  const profile = screen.getByTestId('profile-panel')
  await expect(profile).toBeVisible({ timeout: 30_000 })

  await expect(profile).toContainText('Owner', { timeout: 30_000 })
  await expect(profile.getByTestId('role-select')).toHaveCount(0)
})

test('the Role of a member is one line in his contact info: the word at the start, its value at the end', async ({
  app,
  browser,
  screen
}) => {
  const name = `Profile role line ${String(Date.now())}`
  const roomId = await bobRoomAliceJoined(name)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await app.open(`/rooms/${encodeURIComponent(roomId)}?user=%40bob%3Alocalhost`)
  const profile = screen.getByTestId('profile-panel')
  await expect(profile).toContainText('Owner', { timeout: 30_000 })

  const line = await browser.evaluate(() => {
    const title = [
      ...document.querySelectorAll('[data-testid="profile-panel"] h3')
    ].find(el => el.textContent === 'Role')
    const value = title?.nextElementSibling
    if (!title || !value) return null
    const a = title.getBoundingClientRect()
    const b = value.getBoundingClientRect()
    return {
      sameLine: Math.abs(a.top + a.height / 2 - (b.top + b.height / 2)),
      valueAfterTitle: b.left >= a.right
    }
  })
  expect(line).not.toBeNull()
  expect(line?.sameLine).toBeLessThan(4)
  expect(line?.valueAfterTitle).toBe(true)
})
