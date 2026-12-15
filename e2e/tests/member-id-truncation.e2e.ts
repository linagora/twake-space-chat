// The Matrix id of a member, too long for its row (issue #1205, reported on
// Windows with a large text: the local part shrank to a stump of « @ » while
// the server stayed whole, its end cut without an ellipsis beside « Owner »).
// An id that fits is one line, as before. One that does not takes two: the
// local part, then the server under it, each cut at its end as the last
// resort (D755, completes D632: the server stays in view,
// `worst-case-text.e2e.ts`).
//
// The server of the stack is `localhost`, never wider than a row: the server
// cut by its own ellipsis is proved by `src/ui/RoomMembers.spec.tsx` alone.
import { type Browser, afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { type Fixtures, openRoom, showRoomInfo, signIn } from './flows'
import { overflowsWidth } from './layout'
import { login } from './rooms'
import {
  LONG_LOCALPART,
  aliceRoomWith,
  isTextInView,
  registerPerson
} from './worstCase'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const MEMBER = '[data-testid="member"]'

async function membersOf(
  fixtures: Fixtures,
  room: string,
  width: number
): Promise<void> {
  await fixtures.browser.setViewport({ width, height: 760 })
  await signIn(fixtures)
  await openRoom(fixtures, room)
  await showRoomInfo(fixtures)
}

/**
 * Where the glyphs of `local` and of `server` are drawn in the member row
 * that holds both, and where the row ends: null when no row holds them.
 */
function idGlyphs(
  browser: Browser,
  local: string,
  server: string
): Promise<{
  localTop: number
  localBottom: number
  serverTop: number
  serverRight: number
  rowRight: number
} | null> {
  return browser.evaluate(
    ([css, first, second]) => {
      const row = Array.from(document.querySelectorAll(css)).find(
        element =>
          (element.textContent ?? '').includes(first) &&
          (element.textContent ?? '').includes(second)
      )
      if (!row) return null
      const glyphsOf = (wanted: string): DOMRect | null => {
        const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const start = (node.textContent ?? '').indexOf(wanted)
          if (start < 0) continue
          const range = document.createRange()
          range.setStart(node, start)
          range.setEnd(node, start + wanted.length)
          return range.getBoundingClientRect()
        }
        return null
      }
      const localRect = glyphsOf(first)
      const serverRect = glyphsOf(second)
      if (!localRect || !serverRect) return null
      return {
        localTop: localRect.top,
        localBottom: localRect.bottom,
        serverTop: serverRect.top,
        serverRight: serverRect.right,
        rowRight: row.getBoundingClientRect().right
      }
    },
    [MEMBER, local, server]
  )
}

test('a Matrix id that fits in its row is one line', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Short member ${stamp}`
  await aliceRoomWith(room, [])
  await membersOf({ app, browser, screen }, room, 1280)

  await expect(
    screen.getByTestId('member').filter({ hasText: '@alice:localhost' })
  ).toBeVisible({ timeout: 30_000 })
  const glyphs = await idGlyphs(browser, '@alice', ':localhost')
  expect(glyphs).not.toBeNull()
  // The server right after the local part, on its line
  expect(
    Math.abs((glyphs?.serverTop ?? 0) - (glyphs?.localTop ?? 99))
  ).toBeLessThan(2)
  expect(await isTextInView(browser, MEMBER, '@alice', ':localhost')).toBe(true)
  expect(await isTextInView(browser, MEMBER, ':localhost', '@alice')).toBe(true)
})

test('a Matrix id too long for its row takes two lines, its local part then its server', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Long member ${stamp}`
  const member = await registerPerson(LONG_LOCALPART, `Member ${stamp}`)
  await aliceRoomWith(room, [member])
  await membersOf({ app, browser, screen }, room, 360)

  await expect(
    screen.getByTestId('member').filter({ hasText: `Member ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })
  const start = `@${LONG_LOCALPART.slice(0, 12)}`
  const server = member.userId.slice(member.userId.indexOf(':'))
  // The local part keeps its start, cut at its end; the server reads whole
  expect(await isTextInView(browser, MEMBER, start, server)).toBe(true)
  expect(await isTextInView(browser, MEMBER, server, start)).toBe(true)
  const glyphs = await idGlyphs(browser, start, server)
  expect(glyphs).not.toBeNull()
  // The server is under the local part, not beside what is left of it
  expect(glyphs?.serverTop ?? 0).toBeGreaterThanOrEqual(
    (glyphs?.localBottom ?? Infinity) - 2
  )
  expect(glyphs?.serverRight ?? Infinity).toBeLessThanOrEqual(
    (glyphs?.rowRight ?? 0) + 1
  )
  expect(await overflowsWidth(browser)).toBe(false)
})

test('the two lines of a long id stop before the label of someone invited', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Invited beside ${stamp}`
  const invited = await registerPerson(LONG_LOCALPART, `Guest ${stamp}`)
  const roomId = await aliceRoomWith(room, [])
  // Invited and nothing more: nobody runs a client that would join for them
  const response = await fetch(
    `http://127.0.0.1:8008/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/invite`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${await login('alice')}`
      },
      body: JSON.stringify({ user_id: invited.userId })
    }
  )
  expect(response.ok).toBe(true)
  await membersOf({ app, browser, screen }, room, 360)

  const start = `@${LONG_LOCALPART.slice(0, 12)}`
  const server = invited.userId.slice(invited.userId.indexOf(':'))
  const row = screen.getByTestId('member').filter({ hasText: start })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await expect(row).toContainText('Invited')
  // The label reads whole, and so do the start of the id and its server
  expect(await isTextInView(browser, MEMBER, 'Invited', start)).toBe(true)
  expect(await isTextInView(browser, MEMBER, start, 'Invited')).toBe(true)
  expect(await isTextInView(browser, MEMBER, server, 'Invited')).toBe(true)
  const glyphs = await idGlyphs(browser, start, server)
  expect(glyphs).not.toBeNull()
  expect(glyphs?.serverTop ?? 0).toBeGreaterThanOrEqual(
    (glyphs?.localBottom ?? Infinity) - 2
  )
  // Neither line runs under the label
  const labelLeft = await browser.evaluate(
    ([css, wanted]) => {
      const found = Array.from(document.querySelectorAll(`${css} *`)).find(
        element =>
          element.textContent === 'Invited' &&
          element.closest(css)?.textContent?.includes(wanted)
      )
      return found ? found.getBoundingClientRect().left : null
    },
    [MEMBER, start]
  )
  expect(labelLeft).not.toBeNull()
  expect(glyphs?.serverRight ?? Infinity).toBeLessThanOrEqual(
    (labelLeft ?? 0) + 1
  )
  expect(await overflowsWidth(browser)).toBe(false)
})
