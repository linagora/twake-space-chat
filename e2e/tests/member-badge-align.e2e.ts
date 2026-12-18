import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { inviteAs, login, putRoomState, readRoomState } from './rooms'
import {
  LONG_LOCALPART,
  LONG_NAME,
  aliceRoomWith,
  registerPerson
} from './worstCase'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const MEMBER = '[data-testid="member"]'
const BADGES = ['Owner', 'Moderator', 'Read-only', 'Read only', 'Invited']

test('the role badges of the members end at the same x, whatever the name and the id', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Badge align ${stamp}`
  const jo = await registerPerson('jo', 'Jo')
  const long = await registerPerson(LONG_LOCALPART, LONG_NAME)
  const reader = await registerPerson('reader', null)
  const guest = await registerPerson('guest', `Guest ${stamp}`)
  const roomId = await aliceRoomWith(room, [jo, long, reader])
  const alice = await login('alice')
  const levels = (await readRoomState(roomId, 'm.room.power_levels', '')) ?? {}
  await putRoomState(alice, roomId, 'm.room.power_levels', '', {
    ...levels,
    users: {
      ...(levels.users as Record<string, number> | undefined),
      [jo.userId]: 50,
      [long.userId]: 50,
      [reader.userId]: -1
    }
  })
  await inviteAs(alice, roomId, guest.userId)

  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)
  await showRoomInfo({ screen })
  await expect(
    screen.getByTestId('member').filter({ hasText: `Guest ${stamp}` })
  ).toContainText('Invited', { timeout: 30_000 })
  await expect(
    screen.getByTestId('member').filter({ hasText: 'Jo' }).first()
  ).toContainText('Moderator')

  const edges = await browser.evaluate(
    ([css, words]) =>
      Array.from(document.querySelectorAll(css)).flatMap(row => {
        const badge = Array.from(row.querySelectorAll('*')).find(
          element =>
            element.children.length === 0 &&
            (words as string[]).includes(element.textContent?.trim() ?? '')
        )
        return badge
          ? [
              {
                badge: badge.textContent?.trim() ?? '',
                right: badge.getBoundingClientRect().right,
                rowRight: row.getBoundingClientRect().right
              }
            ]
          : []
      }),
    [MEMBER, BADGES] as const
  )

  expect(edges.length).toBeGreaterThanOrEqual(5)
  const rights = edges.map(edge => edge.right)
  expect({
    edges,
    spread: Math.max(...rights) - Math.min(...rights) <= 1
  }).toEqual({ edges, spread: true })
  for (const edge of edges)
    expect(edge.right).toBeLessThanOrEqual(edge.rowRight + 1)
})
