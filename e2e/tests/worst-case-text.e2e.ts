// Worst-case text as Matrix gives it, on a 360 px phone (Emil skills audit,
// break-ui report E, asked by Clément, 2026-11-09, D632): a Matrix id with
// no name wraps and never scrolls the conversation sideways, and is never
// capitalised (D383); a 200-character author stays in the bubble, its Bot
// badge in view; Arabic reads right to left; a long author leaves the reply
// of a thread in view; a long id stays in its quote, its reply bar, its call
// window; a file keeps its extension and size; a long id in the members
// keeps its server; a long space name and a poll with a long link stay on
// their card.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { type Fixtures, openRoom, showRoomInfo, signIn } from './flows'
import { overflowsWidth } from './layout'
import {
  bobSays,
  bobStartsPoll,
  createRoom,
  createSpaceWithChannel
} from './rooms'
import {
  LONG_LOCALPART,
  LONG_NAME,
  UNBREAKABLE,
  aliceRoomWith,
  directionOf,
  firstLetterTransforms,
  isTextInView,
  overflowingAcross,
  registerPerson,
  rings,
  says,
  sends
} from './worstCase'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const PHONE = { width: 360, height: 760 }

async function onPhone(fixtures: Fixtures): Promise<void> {
  await fixtures.browser.setViewport(PHONE)
  await signIn(fixtures)
}

test('a Matrix id without a name wraps in its line and never scrolls the conversation sideways', async ({
  app,
  browser,
  screen
}) => {
  const name = `Nameless line ${String(Date.now())}`
  const nameless = await registerPerson(LONG_LOCALPART, null)
  const roomId = await aliceRoomWith(name, [nameless])
  await says(nameless, roomId, 'Hello from a bridge')
  await onPhone({ app, browser, screen })
  await openRoom({ screen }, name)

  const line = screen
    .getByTestId('room-line')
    .filter({ hasText: nameless.userId })
  await expect(line.first()).toBeVisible({ timeout: 30_000 })
  expect(await overflowingAcross(browser, '[data-testid="room-line"]')).toEqual(
    []
  )
  expect(await overflowingAcross(browser, '[data-testid="timeline"]')).toEqual(
    []
  )
  expect(await overflowsWidth(browser)).toBe(false)
})

test('a Matrix id reads as it is, a name takes its capital', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const named = `lowercase capitals ${stamp}`
  const nameless = await registerPerson(LONG_LOCALPART, null)
  const lower = await registerPerson('lower', `élodie ${stamp}`)
  const roomId = await aliceRoomWith(named, [lower, nameless])
  await says(lower, roomId, `Bonjour ${stamp}`)
  await says(nameless, roomId, `Hello ${stamp}`)
  // No name, no other member with a name: the room goes by the id
  const unnamedId = await aliceRoomWith(null, [nameless])
  await says(nameless, unnamedId, `Alone ${stamp}`)
  await onPhone({ app, browser, screen })

  // The room list: the room named after the id, the author of the preview
  const rows = screen.getByTestId('room-row')
  await expect(rows.filter({ hasText: `Alone ${stamp}` })).toBeVisible({
    timeout: 30_000
  })
  await expect(rows.filter({ hasText: named })).toBeVisible()
  const inRows = await firstLetterTransforms(
    browser,
    '[data-testid="room-row"] *',
    nameless.userId
  )
  expect(inRows).not.toEqual([])
  expect(inRows).not.toContain('uppercase')
  // The name of the other room still takes its capital
  expect(
    await firstLetterTransforms(browser, '[data-testid="room-name"]', named)
  ).toEqual(['uppercase'])

  // The authors of the conversation
  await openRoom({ screen }, named)
  await expect(screen.getByText(`Hello ${stamp}`)).toBeVisible({
    timeout: 30_000
  })
  expect(
    await firstLetterTransforms(
      browser,
      '[data-testid="message-author"] *',
      `élodie ${stamp}`
    )
  ).toContain('uppercase')
  const ofId = await firstLetterTransforms(
    browser,
    '[data-testid="message-author"] *',
    nameless.userId
  )
  expect(ofId).not.toEqual([])
  expect(ofId).not.toContain('uppercase')
})

test('a 200-character author stays inside the bubble, the Bot badge in view', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Long bot ${stamp}`
  // An id that starts with @bot_ is a bot (DECISION.md D27)
  const bot = await registerPerson('bot_wc', LONG_NAME)
  const roomId = await aliceRoomWith(name, [bot])
  const text = `Report ready ${stamp}`
  await says(bot, roomId, text)
  await onPhone({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByText(text)).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('bot-badge').first()).toBeVisible()

  const escapes = await browser.evaluate((wanted: string) => {
    const message = Array.from(
      document.querySelectorAll('[data-testid="message"]')
    ).find(element => (element.textContent ?? '').includes(wanted))
    const box = message?.querySelector('[data-testid="message-bubble"]')
    if (!box) return ['no bubble']
    const bubble = box.getBoundingClientRect()
    // The name in the bubble, not the avatar beside it (same test id)
    return ['message-author', 'bot-badge'].flatMap(id => {
      const rect = box
        .querySelector(`[data-testid="${id}"]`)
        ?.getBoundingClientRect()
      if (!rect) return [`${id} missing`]
      return rect.left >= bubble.left - 1 && rect.right <= bubble.right + 1
        ? []
        : [`${id} ${String(rect.right)} > ${String(bubble.right)}`]
    })
  }, text)
  expect(escapes).toEqual([])
  expect(await overflowsWidth(browser)).toBe(false)
})

test('a name and a message in Arabic read right to left', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `نور الهدى عبد الرحمن — فريق المبيعات ${stamp}`
  const author = `نور الهدى ${stamp}`
  const text = `مرحبا بالجميع! الاجتماع في 10:30 ${stamp}`
  const noor = await registerPerson('noor', author)
  const roomId = await aliceRoomWith(room, [noor])
  await says(noor, roomId, text)
  await onPhone({ app, browser, screen })

  await expect(
    screen.getByTestId('room-row').filter({ hasText: stamp })
  ).toBeVisible({ timeout: 30_000 })
  expect(await directionOf(browser, '[data-testid="room-name"]', room)).toBe(
    'rtl'
  )

  await screen.getByTestId('room-row').filter({ hasText: stamp }).click()
  await expect(screen.getByText(text)).toBeVisible({ timeout: 30_000 })
  expect(
    await directionOf(browser, '[data-testid="message-bubble"]', text)
  ).toBe('rtl')
  expect(
    await directionOf(browser, '[data-testid="message-author"]', author)
  ).toBe('rtl')

  // Typed in the composer, right to left too: the caret where the words are
  await screen.getByTestId('composer-input').fill('شكرا لكم')
  expect(
    await directionOf(browser, '[data-testid="composer-input"]', 'شكرا لكم')
  ).toBe('rtl')
})

test('a long author leaves the last reply of a thread in view on its card', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Long thread ${stamp}`
  const talker = await registerPerson('talker', LONG_NAME)
  const roomId = await aliceRoomWith(name, [talker])
  const rootId = await says(talker, roomId, `Question ${stamp}`)
  await says(talker, roomId, 'Short answer', rootId)
  await onPhone({ app, browser, screen })
  await openRoom({ screen }, name)

  await expect(screen.getByTestId('thread-card')).toBeVisible({
    timeout: 30_000
  })
  expect(
    await isTextInView(browser, '[data-testid="thread-card"]', 'Short answer')
  ).toBe(true)
})

test('a long Matrix id stays inside its quote and the reply bar of the composer', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Long quote ${stamp}`
  const nameless = await registerPerson(LONG_LOCALPART, null)
  const roomId = await aliceRoomWith(name, [nameless])
  const quoted = `Quote me ${stamp}`
  await says(nameless, roomId, quoted)
  await onPhone({ app, browser, screen })
  await openRoom({ screen }, name)

  const message = screen.getByTestId('message').filter({ hasText: quoted })
  await expect(message).toBeVisible({ timeout: 30_000 })
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-reply').click()
  await expect(screen.getByTestId('composer-context')).toBeVisible()
  expect(
    await overflowingAcross(browser, '[data-testid="composer-context"]')
  ).toEqual([])

  await screen.getByTestId('composer-input').fill(`Answer ${stamp}`)
  await screen.getByTestId('composer-input').press('Enter')
  await expect(
    screen.getByTestId('message-quote').filter({ hasText: quoted })
  ).toBeVisible({ timeout: 30_000 })
  expect(
    await overflowingAcross(browser, '[data-testid="message-quote"]')
  ).toEqual([])
  expect(await overflowsWidth(browser)).toBe(false)
})

test('a file with a long name keeps its extension and its size in view', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Long file ${stamp}`
  const sender = await registerPerson('filer', 'Filer')
  const roomId = await aliceRoomWith(name, [sender])
  const fileName = `IMG_20250914_183022_HDR_portrait_edited_edited_final_v12_approved_${stamp}.zip`
  await sends(sender, roomId, 'm.room.message', {
    msgtype: 'm.file',
    body: fileName,
    url: 'mxc://localhost/worstcasefile',
    info: { mimetype: 'application/zip', size: 4_200_000 }
  })
  await onPhone({ app, browser, screen })
  await openRoom({ screen }, name)

  const chip = '[data-testid="message"] .MuiChip-root'
  await expect(
    screen.getByTestId('message').filter({ hasText: stamp })
  ).toBeVisible({ timeout: 30_000 })
  expect(await isTextInView(browser, chip, '.zip')).toBe(true)
  expect(await isTextInView(browser, chip, '4.2 MB')).toBe(true)
})

test('an incoming call from a long Matrix id fits its window', async ({
  app,
  browser,
  screen
}) => {
  const name = `Long ring ${String(Date.now())}`
  const nameless = await registerPerson(LONG_LOCALPART, null)
  const roomId = await aliceRoomWith(name, [nameless])
  await says(nameless, roomId, 'Calling you')
  await onPhone({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })
  await rings(nameless, roomId)

  await expect(screen.getByTestId('incoming-call')).toBeVisible({
    timeout: 30_000
  })
  expect(
    await overflowingAcross(browser, '[data-testid="incoming-call-card"]')
  ).toEqual([])
  // A name over two lines at most: Answer and Decline stay where they are
  const layout = await browser.evaluate(() => {
    const title = document.getElementById('call-invite-name')
    const answer = document.querySelector('[data-testid="answer-call"]')
    if (!title || !answer) return null
    return {
      lines:
        title.getBoundingClientRect().height /
        parseFloat(getComputedStyle(title).lineHeight),
      answerBottom: answer.getBoundingClientRect().bottom,
      screenBottom: window.innerHeight
    }
  })
  expect(layout).not.toBeNull()
  expect(layout?.lines ?? 99).toBeLessThanOrEqual(2.1)
  expect(layout?.answerBottom ?? 9999).toBeLessThanOrEqual(
    layout?.screenBottom ?? 0
  )
  await screen.getByTestId('decline-call').click()
})

test('a space with a 120-letter name stays on its card', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `${UNBREAKABLE}${stamp}`
  await createSpaceWithChannel(space, `Channel ${stamp}`)
  await onPhone({ app, browser, screen })

  await screen
    .getByTestId('room-row')
    .filter({ hasText: UNBREAKABLE })
    .click({ timeout: 30_000 })
  await expect(screen.getByTestId('space-landing')).toBeVisible({
    timeout: 30_000
  })
  expect(
    await overflowingAcross(browser, '[data-testid="space-landing"]')
  ).toEqual([])
  expect(await overflowsWidth(browser)).toBe(false)
})

// Report E #26: two ids that differ by their server alone
// (`@alice:linagora.com`, `@alice:linagora.com.evil.example`) never read the
// same in the members: a long id is cut in its middle, its server in view
test('a long Matrix id in the members keeps its server in view', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Long member ${stamp}`
  const member = await registerPerson(LONG_LOCALPART, `Member ${stamp}`)
  await aliceRoomWith(name, [member])
  await onPhone({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  const row = screen
    .getByTestId('member')
    .filter({ hasText: `Member ${stamp}` })
  await expect(row).toBeVisible({ timeout: 30_000 })
  const server = member.userId.slice(member.userId.indexOf(':'))
  const start = LONG_LOCALPART.slice(0, 12)
  // The server and the start of the id, in that row among the others
  expect(
    await isTextInView(browser, '[data-testid="member"]', server, start)
  ).toBe(true)
  expect(
    await isTextInView(browser, '[data-testid="member"]', `@${start}`, server)
  ).toBe(true)
  expect(await overflowsWidth(browser)).toBe(false)
})

test('a poll whose question holds a long link stays inside the poll', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Long poll ${stamp}`
  const roomId = await createRoom(name, 'A poll follows')
  await bobStartsPoll(
    roomId,
    `Which design? https://example.org/designs/${'a'.repeat(160)}${stamp}`,
    ['First', 'Second']
  )
  await bobSays(roomId, `After the poll ${stamp}`)
  await onPhone({ app, browser, screen })
  await openRoom({ screen }, name)

  await expect(screen.getByTestId('poll')).toBeVisible({ timeout: 30_000 })
  expect(await overflowingAcross(browser, '[data-testid="poll"]')).toEqual([])
  expect(await overflowsWidth(browser)).toBe(false)
})

// Chromium decodes no TIFF, as it decodes no HEIC: both are `image/*` to the
// composer, whose tile must not stay a broken image nor open an empty viewer.
const UNDECODABLE = new URL('../fixtures/photo.tiff', import.meta.url).pathname

test('a picture the browser cannot decode waits as a file tile and opens no viewer', async ({
  app,
  browser,
  screen
}) => {
  const name = `Undecodable ${String(Date.now())}`
  await createRoom(name, 'A file follows')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('composer-file').setInputFiles(UNDECODABLE)

  const tile = screen.getByTestId('composer-attachment')
  await expect(tile).toBeVisible({ timeout: 30_000 })
  await expect(tile).toContainText('photo.tiff')
  // No broken image, nothing to press that opens a viewer
  await expect(tile.locator('img')).toHaveCount(0)
  await expect(screen.getByTestId('composer-attachment-open')).toHaveCount(0)
  await tile.click()
  await expect(screen.getByTestId('image-viewer')).toHaveCount(0)
  expect(await overflowsWidth(browser)).toBe(false)
})

test('the longest key of Settings › Shortcuts stays beside its name and clear of « Change », on a phone', async ({
  app,
  browser,
  screen
}) => {
  await browser.setViewport({ width: 320, height: 760 })
  await signIn({ app, browser, screen })
  try {
    await browser.evaluate(() => {
      const key = (code: string, alt = false): object => ({
        code,
        mod: false,
        alt,
        shift: false
      })
      localStorage.setItem(
        'twake-chat.shortcuts',
        JSON.stringify({
          openSpotchat: {
            code: 'PageDown',
            mod: true,
            alt: true,
            shift: true,
            label: 'PageDown'
          },
          previousRoom: key('ArrowUp', true),
          nextRoom: key('ArrowDown', true),
          openThread: key('KeyT', true),
          closeThread: { ...key('KeyT', true), shift: true }
        })
      )
      return true
    })
    await browser.reload()
    await screen.getByTestId('open-settings').click()
    await screen.getByTestId('open-shortcuts').click()

    const row = screen.getByTestId('shortcut-openSpotchat')
    await expect(row.locator('kbd')).toBeVisible({ timeout: 30_000 })
    // Real geometry: the key never goes under « Change », nor past the row
    const boxes = await browser.evaluate(() => {
      const row = document.querySelector(
        '[data-testid="shortcut-openSpotchat"]'
      )
      const key = row?.querySelector('kbd')?.getBoundingClientRect()
      const change = row
        ?.querySelector('[data-testid="shortcut-change-openSpotchat"]')
        ?.getBoundingClientRect()
      const frame = row?.getBoundingClientRect()
      if (!key || !change || !frame) return null
      const overlaps =
        key.left < change.right &&
        change.left < key.right &&
        key.top < change.bottom &&
        change.top < key.bottom
      return { overlaps, past: key.right > frame.right + 1 }
    })
    expect(boxes).toEqual({ overlaps: false, past: false })
    expect(await overflowsWidth(browser)).toBe(false)
  } finally {
    await browser.evaluate(() => {
      localStorage.removeItem('twake-chat.shortcuts')
      return true
    })
  }
})
