// The room list and the Create page of the Figma mockups (D187): the chips
// All / Spaces / Broadcast / Direct, the Create page with its contacts, and
// the two steps of a new group, with its end-to-end encryption.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { cssOf, openRoom, showRoomInfo, signIn } from './flows'
import {
  aliceSays,
  bobInvitesAlice,
  bobSays,
  createDirectRoom,
  createRoom,
  createSpaceWithChannel,
  findRoomId,
  membershipOf,
  readRoomState
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the chips Spaces and Direct filter the list, All brings everything back', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const plain = `Plain ${stamp}`
  const space = `Space ${stamp}`
  const channel = `Channel ${stamp}`
  await createRoom(plain, `Hello ${stamp}`)
  await createSpaceWithChannel(space, channel)
  await createDirectRoom(`Direct ${stamp}`)
  await signIn({ app, browser, screen })
  const row = (name: string) =>
    screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row(plain)).toBeVisible({ timeout: 30_000 })

  // A space and the rooms inside a space, not the rest
  await screen.getByTestId('room-view-spaces').click()
  await expect(row(space)).toBeVisible()
  await expect(row(channel)).toBeVisible()
  await expect(row(plain)).toHaveCount(0)

  // Direct: only conversations between people
  await screen.getByTestId('room-view-directs').click()
  await expect(row(plain)).toHaveCount(0)
  await expect(row(space)).toHaveCount(0)
  await expect(row(`Direct ${stamp}`)).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('room-view-broadcasts').click()
  await expect(row(plain)).toHaveCount(0)

  await screen.getByTestId('room-view-all').click()
  await expect(row(plain)).toBeVisible()
  await expect(row(space)).toBeVisible()
})

test('a user creates an encrypted group: add people, then create a group', async ({
  app,
  browser,
  screen
}) => {
  const name = `Secret ${String(Date.now())}`
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // The pen opens the Create page in place of the list
  await screen.getByTestId('create-room').click()
  await expect(screen.getByTestId('create-hub')).toBeVisible()
  await expect(screen.getByTestId('create-feed')).toBeVisible()
  await expect(screen.getByTestId('create-space')).toBeVisible()
  await screen.getByTestId('create-group').click()

  // The steps take the main view, the room list beside them (D326)
  await expect(screen.getByTestId('create-group-people')).toBeVisible()
  await expect(screen.getByTestId('room-list')).toBeVisible()

  // Step 1: bob is found, picked into the strip, then « Next »
  await screen.getByTestId('create-people-search').fill('bob')
  const bob = screen
    .getByTestId('create-people-option')
    .filter({ hasText: 'bob' })
  await expect(bob.first()).toBeVisible({ timeout: 30_000 })
  await bob.first().click()
  await expect(bob.first()).toHaveAttribute('aria-checked', 'true')
  // The pick clears the search, ready for the next person (#570)
  await expect(screen.getByTestId('create-people-search')).toHaveValue('')
  // More people join the strip, which scrolls sideways: never over the title
  const options = screen.getByTestId('create-people-option')
  await expect(options.nth(2)).toBeVisible({ timeout: 30_000 })
  let picked = 1
  for (const option of await options.all()) {
    if (picked === 3) break
    if ((await option.getAttribute('aria-checked')) === 'true') continue
    await option.click()
    picked += 1
  }
  const nextButton = screen.getByTestId('create-group-next')
  await expect(nextButton).toHaveText('Next (3)')
  // Back arrow and search share the header row; the picked sit in one strip
  const back = await screen.getByTestId('create-cancel').boundingBox()
  const search = await screen.getByTestId('create-people-search').boundingBox()
  expect(Math.abs((back?.y ?? 0) - (search?.y ?? 99))).toBeLessThan(30)
  await expect(screen.getByTestId('create-people-picked')).toHaveCount(1)
  await expect(screen.getByTestId('create-people-picked-person')).toHaveCount(3)
  // « Clear all » empties the pick: no number then, and no « Select all »
  await screen.getByTestId('create-people-deselect-all').click()
  await expect(nextButton).toHaveText('Next')
  await expect(screen.getByTestId('create-people-select-all')).toHaveCount(0)
  await options.nth(0).click()
  await expect(nextButton).toHaveText('Next (1)')
  // « Next » at its own width, not across the pane (Bob, 2026-10-23)
  const next = await screen.getByTestId('create-group-next').boundingBox()
  const step = await screen.getByTestId('create-group-people').boundingBox()
  expect(next?.width ?? 0).toBeLessThan((step?.width ?? 0) / 2)
  // The id and the e-mail stay grey, even for someone online
  expect(
    await cssOf(
      { browser },
      '[data-testid="create-people-option"] .MuiListItemText-secondary',
      'color'
    )
  ).not.toBe('rgb(10, 132, 255)')
  await screen.getByTestId('create-group-next').click()

  // Step 2: encrypted and public exclude each other
  await screen.getByTestId('create-name').fill(name)
  await screen.getByTestId('create-public').check()
  await expect(screen.getByTestId('create-encrypted')).toBeDisabled()
  await screen.getByTestId('create-public').uncheck()
  await screen.getByTestId('create-encrypted').check()
  await expect(screen.getByTestId('create-public')).toBeDisabled()
  await screen.getByTestId('create-submit').click()
  await expect(
    screen.getByTestId('room-row').filter({ hasText: name })
  ).toBeVisible({ timeout: 30_000 })

  const roomId = await findRoomId(name)
  expect(await readRoomState(roomId, 'm.room.encryption', '')).toEqual({
    algorithm: 'm.megolm.v1.aes-sha2'
  })
  expect(await membershipOf(roomId, '@bob:localhost')).toBe('invite')

  // The new group greets with what it offers, encryption included
  await expect(screen.getByTestId('empty-conversation')).toContainText(
    'End-to-end encrypted messages',
    { timeout: 30_000 }
  )
})

test('in Compact the people of « Add people » shrink as the room list (D349)', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  const option = screen.getByTestId('create-people-option').first()
  const rowHeight = async (): Promise<number> => {
    await screen.getByTestId('create-room').click()
    await screen.getByTestId('create-group').click()
    await expect(option).toBeVisible({ timeout: 30_000 })
    const height = (await option.boundingBox())?.height ?? 0
    await screen.getByTestId('create-cancel').click()
    return height
  }
  const comfortable = await rowHeight()
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('density-compact').click()
  await screen.getByTestId('nav-chat').click()
  // 32 px avatar and one line under the name, never under a 24 px target
  const compact = await rowHeight()
  expect(compact).toBeLessThan(comfortable)
  expect(compact).toBeGreaterThanOrEqual(24)
  // The kind badge of a row grows in Compact: 16 px, its glyph 12 px
  const badge = screen.getByTestId('room-kind-badge').first()
  await expect(badge).toBeVisible({ timeout: 30_000 })
  expect((await badge.boundingBox())?.width).toBe(16)

  // Back to the defaults for the tests that follow in this browser
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('density-comfortable').click()
})

test('a contact of the Create page opens the direct conversation with them', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-search').fill('bo')
  const bob = screen.getByTestId('create-contact').filter({ hasText: 'bob' })
  await expect(bob.first()).toBeVisible({ timeout: 30_000 })
  await bob.first().click()
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
  // The page gave way to the room list and the conversation
  await expect(screen.getByTestId('create-hub')).toHaveCount(0)
})

test('a search finds an invited room, joined at once, and a search without a match says so (D187)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Invited ${stamp}`
  await bobInvitesAlice(name)
  await signIn({ app, browser, screen })
  const invite = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(invite).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('invite')).toHaveCount(0)

  const search = screen.getByTestId('room-list-search')
  await search.fill(`nothing like ${stamp}`)
  await expect(invite).toHaveCount(0)
  await expect(screen.getByTestId('room-list')).toContainText(
    'No conversation found.'
  )
  await expect(screen.getByTestId('room-list')).not.toContainText(
    'No conversation yet.'
  )
  await search.fill(name)
  await expect(invite).toBeVisible()
  // The count is said in a status (A10Y-6)
  await expect(
    screen.getByRole('status').filter({ hasText: '1 conversation found' })
  ).toHaveCount(1)
  // The joined room is what the search found
  await expect(screen.getByTestId('room-list')).not.toContainText(
    'No conversation found.'
  )
})

test('a « mentions only » room keeps its count in grey, and neither the Chat badge nor the title count it (D187)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Quiet count ${stamp}`
  const roomId = await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await screen.getByTestId('info-more').click()
  await screen.getByTestId('level-mentions').click()
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('room-muted')).toBeVisible({ timeout: 30_000 })

  const chatCount = async (): Promise<string> =>
    ((await screen.getByTestId('nav-chat').textContent()) ?? '').replace(
      /\D/g,
      ''
    )
  const titleCount = async (): Promise<string> =>
    (await browser.evaluate(() => document.title)).replace(
      /^\((\d+)\).*$/,
      '$1'
    )
  // alice is the account of both workers: another test may move the totals
  // meanwhile. Counted, the room would raise them at each try
  await screen.getByTestId('room-view-all').click()
  let kept = false
  for (let message = 1; message <= 3 && !kept; message += 1) {
    const before = await chatCount()
    await bobSays(roomId, `More ${String(message)} ${stamp}`)
    await expect(row.getByTestId('unread-badge')).toHaveText(String(message), {
      timeout: 30_000
    })
    kept = (await chatCount()) === before
  }
  expect(kept).toBe(true)
  // The title says what the badge says
  const title = await browser.evaluate(() => document.title)
  expect(title.startsWith('(') ? await titleCount() : '').toBe(
    await chatCount()
  )
})

test('the title of the tab counts the unread messages, as the Chat badge does (D182)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Two messages ${stamp}`
  const roomId = await createRoom(name, 'First')
  await bobSays(roomId, `Second ${stamp}`)
  await signIn({ app, browser, screen })
  await expect(
    screen.getByTestId('room-row').filter({ hasText: name })
  ).toBeVisible({ timeout: 30_000 })

  const badge = async (): Promise<number> =>
    Number(
      ((await screen.getByTestId('nav-chat').textContent()) ?? '').replace(
        /\D/g,
        ''
      )
    )
  await expect.poll(badge, { timeout: 30_000 }).toBeGreaterThanOrEqual(2)
  const count = await badge()
  await expect
    .poll(() => browser.evaluate(() => document.title))
    .toMatch(new RegExp(`^\\(${String(count)}\\) `))
})

test('a room named in lower case starts with a capital in the list (D209)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`lower case ${stamp}`, 'Hello')
  await signIn({ app, browser, screen })
  const row = screen
    .getByTestId('room-row')
    .filter({ hasText: new RegExp(`case ${stamp}`) })
  await expect(row.getByTestId('room-name')).toContainText(
    `Lower case ${stamp}`,
    { timeout: 30_000 }
  )
})

test('the author of the last message starts with a capital, as the name (D209)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Author case ${stamp}`
  const roomId = await createRoom(name, 'Hello')
  await bobSays(roomId, `Hi ${stamp}`)
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('room-preview')).toHaveText(`Hi ${stamp}`, {
    timeout: 30_000
  })

  // The display name of bob stays « bob » in Matrix; the line draws « Bob »
  const transform = await browser.evaluate((roomName: string) => {
    const rows = [...document.querySelectorAll('[data-testid="room-row"]')]
    const line = rows
      .find(r => r.textContent?.includes(roomName))
      ?.querySelector('[data-testid="room-preview"]')?.parentElement
    return line ? getComputedStyle(line, '::first-letter').textTransform : ''
  }, name)
  expect(transform).toBe('uppercase')
})

test('an unread room shows its count at the right end of its row, centred on it, its time hidden and its kind staying on its avatar', async ({
  app,
  browser,
  screen
}) => {
  // Clément, 2026-11-06: « remet le badge rouge de notif à droite des tiles
  // [...] Quand le badge est présent l'heure n'est pas affichée, et le badge
  // est centré verticalement dans la tile. »
  const name = `Count at right ${String(Date.now())}`
  // bob writes the first message: the room is unread for alice
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  const avatar = row.getByTestId('room-avatar')
  const badge = row.getByTestId('unread-badge')
  await expect(badge).toHaveText('1', { timeout: 30_000 })
  await expect(badge).toHaveAttribute('aria-label', /1/)
  await expect(avatar.getByTestId('unread-badge')).toHaveCount(0)
  // The kind stays on the avatar while the room is unread
  await expect(avatar.getByTestId('room-kind-badge')).toHaveAttribute(
    'data-kind',
    'channel'
  )
  // No time while the badge is there
  await expect(row.getByTestId('room-time')).not.toBeVisible()

  // At the right end of the row, centred on its whole height; the pointer
  // off the rows, whose hover hides the badge
  await screen.getByTestId('nav-chat').hover()
  const box = await badge.boundingBox()
  const picture = await avatar.boundingBox()
  const tile = await row.boundingBox()
  expect(box && picture && tile).toBeTruthy()
  if (box && picture && tile) {
    expect(box.x).toBeGreaterThan(picture.x + picture.width)
    expect(tile.x + tile.width - (box.x + box.width)).toBeLessThanOrEqual(24)
    expect(
      Math.abs(box.y + box.height / 2 - (tile.y + tile.height / 2))
    ).toBeLessThanOrEqual(2)
  }

  // The menu of the row takes the place of the badge, which gives way
  await row.hover()
  await expect(
    screen.getByRole('button', { name: `Options of ${name}` })
  ).toBeVisible()
  await expect(badge).not.toBeVisible()

  // Read: no count, the time back, the kind still on the avatar
  await openRoom({ screen }, name)
  await expect(row.getByTestId('unread-badge')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(row.getByTestId('room-time')).toBeVisible()
  await expect(avatar.getByTestId('room-kind-badge')).toHaveAttribute(
    'data-kind',
    'channel'
  )
})

test('a space row shows no message of its room, which its card no longer shows (D170)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Quiet space ${stamp}`
  const { spaceId } = await createSpaceWithChannel(
    space,
    `Quiet channel ${stamp}`
  )
  await aliceSays(spaceId, `Old space message ${stamp}`)
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: space })
  await expect(row).toBeVisible({ timeout: 30_000 })

  await expect(row.getByTestId('room-preview')).toHaveCount(0)
  await expect(row).not.toContainText(`Old space message ${stamp}`)
})

test('a row follows the colours of NavItem of twake-mui: grey selection, name in the text colour (D241)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Navspace ${stamp}`
  const channel = `Navchannel ${stamp}`
  await createSpaceWithChannel(space, channel)
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: channel })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await row.click()
  await expect(row).toHaveAttribute('aria-current', 'page')

  const colours = await browser.evaluate((name: string) => {
    const rows = [...document.querySelectorAll('[data-testid="room-row"]')]
    const selected = rows.find(r => r.textContent?.includes(name))!
    const rgb = (value: string) => value.match(/[\d.]+/g)!.map(Number)
    const probe = document.createElement('span')
    probe.className = 'MuiTypography-root'
    probe.style.color = 'var(--twake-palette-primary-main)'
    document.body.append(probe)
    const primary = getComputedStyle(probe).color
    probe.style.color = 'var(--twake-palette-text-primary)'
    const text = getComputedStyle(probe).color
    probe.remove()
    return {
      background: rgb(getComputedStyle(selected).backgroundColor),
      name: getComputedStyle(
        selected.querySelector('[data-testid="room-name"]')!
      ).color,
      chevron: getComputedStyle(
        document.querySelector('[data-testid="room-row-expander"]')!
      ).color,
      primary,
      text
    }
  }, channel)
  // action.selected: a grey, no tint of blue
  const [r, g, b] = colours.background
  expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(6)
  // Not primary: its blue on the grey selection is 4.18, under AA (D241)
  expect(colours.name).toBe(colours.text)
  // The chevron of NavDropdown: the colour of the text
  expect(colours.chevron).toBe(colours.text)

  // The chevron never overlaps the time of its row
  const gap = await browser.evaluate(() => {
    const chevron = document
      .querySelector('[data-testid="room-row-expander"]')!
      .getBoundingClientRect()
    const time = document
      .querySelector('[data-testid="room-row-expander"]')!
      .closest('li')!
      .querySelector('[data-testid="room-time"]')
      ?.getBoundingClientRect()
    return time ? chevron.left - time.right : 1
  })
  expect(gap).toBeGreaterThanOrEqual(0)
})

test('the grey of the selected room sits as far from the left edge of the list as from the right, with 12 px corners, its avatar still 16 px in (D739)', async ({
  app,
  browser,
  screen
}) => {
  // Clément, 2026-11-19 (reverses D603): the row keeps 8 px on each side and
  // its fill is a pill; the scroller reserves the gutter on both edges, so the
  // gap on the left equals the one the scrollbar makes on the right
  const name = `Inset row ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await row.click()
  await expect(row).toHaveAttribute('aria-current', 'page')

  const edges = await browser.evaluate((roomName: string) => {
    const list = document.querySelector('[data-testid="room-list"]')!
    const selected = [
      ...document.querySelectorAll('[data-testid="room-row"]')
    ].find(
      r =>
        r.getAttribute('aria-current') === 'page' &&
        r.textContent?.includes(roomName)
    )!
    const avatar = selected.querySelector('[data-testid="room-avatar"]')!
    // The whole box of the list, its scrollbar included: the gap on the right
    // is the scrollbar plus the inset
    const box = list.getBoundingClientRect()
    const drawn = selected.getBoundingClientRect()
    const style = getComputedStyle(selected)
    return {
      left: drawn.left - box.left,
      right: box.right - drawn.right,
      avatar: avatar.getBoundingClientRect().left - drawn.left,
      radii: [
        style.borderTopLeftRadius,
        style.borderTopRightRadius,
        style.borderBottomLeftRadius,
        style.borderBottomRightRadius
      ]
    }
  }, name)
  // Off the edges (the fill does not touch the list), the same on both sides
  expect(edges.left).toBeGreaterThanOrEqual(8)
  expect(Math.abs(edges.left - edges.right)).toBeLessThanOrEqual(1)
  expect(Math.round(edges.avatar)).toBe(16)
  expect(edges.radii).toEqual(['12px', '12px', '12px', '12px'])
})

test('the room list header has the folder and Create actions only, rows have a 48 px avatar, the current tab is blue (design review V2)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Header ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row).toBeVisible({ timeout: 30_000 })

  // No assistant button above the list: it is in Settings › Assistant
  await expect(screen.getByTestId('open-assistant')).toHaveCount(0)
  await expect(screen.getByTestId('activate-assistant')).toHaveCount(0)
  await expect(screen.getByTestId('recover-assistant')).toHaveCount(0)
  // No round « Create folder » chip: folders are made in Settings (D348)
  await expect(screen.getByTestId('room-view-create')).toHaveCount(0)
  await expect(screen.getByTestId('create-room')).toBeVisible()

  // The avatar of Figma: 48 px, the name in the text colour, the icon tokens
  const sizes = await browser.evaluate(
    ([testId]) => {
      const el = [...document.querySelectorAll('[data-testid="room-row"]')]
        .find(node => node.textContent?.includes(testId ?? ''))
        ?.querySelector('.MuiAvatar-root')
      const rect = el?.getBoundingClientRect()
      return rect ? [Math.round(rect.width), Math.round(rect.height)] : []
    },
    [name]
  )
  expect(sizes).toEqual([48, 48])

  // The current tab of the bottom bar is the primary colour
  const navColor = await browser.evaluate(() => {
    const nav = document.querySelector('[data-testid="nav-chat"]')
    return nav ? getComputedStyle(nav).color : ''
  })
  // #0A84FF, the main of the palette of twake-mui
  expect(navColor).toBe('rgb(10, 132, 255)')
})

test('a long press on a room row opens its menu and not the room', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Press ${stamp}`
  await createRoom(name, `Pressed ${stamp}`)
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row).toBeVisible({ timeout: 30_000 })
  // The runner has no touch: the events a finger would send
  await browser.evaluate(async text => {
    const element = [
      ...document.querySelectorAll('[data-testid="room-row"]')
    ].find(candidate => candidate.textContent.includes(text))
    if (!element) throw new Error(`no row ${text}`)
    const init = {
      bubbles: true,
      cancelable: true,
      pointerType: 'touch',
      clientX: 100,
      clientY: 100
    }
    element.dispatchEvent(new PointerEvent('pointerdown', init))
    await new Promise(resolve => setTimeout(resolve, 700))
    element.dispatchEvent(new PointerEvent('pointerup', init))
    element.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true })
    )
  }, name)
  await expect(screen.getByTestId('toggle-mute')).toBeVisible()
  // The click that ended the press opened no room: the page did not move
  await expect(row).not.toHaveAttribute('aria-current', 'page')
  expect(await browser.evaluate(() => location.pathname)).not.toContain(
    '/rooms/'
  )
  await expectNoAxeViolations(browser)
})

test('the line between two rooms runs from the start of the name to the time', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Line one ${stamp}`, 'First')
  await createRoom(`Line two ${stamp}`, 'Second')
  await signIn({ app, browser, screen })
  await expect(
    screen.getByTestId('room-row').filter({ hasText: `Line two ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })
  await expect(
    screen.getByTestId('room-row').filter({ hasText: `Line one ${stamp}` })
  ).toBeVisible()

  const gaps = await browser.evaluate(() => {
    const row = [...document.querySelectorAll('[data-testid="room-row"]')]
      .map(el => el.closest('li'))
      .find(li => li?.previousElementSibling?.tagName === 'LI')
    const name = row?.querySelector('[data-testid="room-name"]')
    const time = row?.querySelector('[data-testid="room-time"]')
    if (!row || !name || !time) return null
    const line = getComputedStyle(row, '::before')
    const box = row.getBoundingClientRect()
    return {
      lineStart: parseFloat(line.left),
      lineEnd: box.width - parseFloat(line.right),
      nameStart: name.getBoundingClientRect().left - box.left,
      timeEnd: time.getBoundingClientRect().right - box.left
    }
  })
  expect(gaps).not.toBeNull()
  // Not from edge to edge: under the name, up to the end of the time, both
  // counted from the edge of the item, whose 8 px inset they carry (D739)
  expect((gaps?.lineStart ?? 0) > 8).toBe(true)
  expect(
    Math.abs((gaps?.lineStart ?? 0) - (gaps?.nameStart ?? 99))
  ).toBeLessThan(3)
  expect(Math.abs((gaps?.lineEnd ?? 0) - (gaps?.timeEnd ?? 99))).toBeLessThan(3)
})
