// The Matrix id of a member, too long for its row (issue #1205, reported on
// Windows with a large text: the local part shrank to a stump of « @ » while
// the server stayed whole, its end cut without an ellipsis beside « Owner »).
// The id is cut at its end, as any one-line text: its start always reads.
// Reverses the member id of D632, which kept the server in view.
//
// The server of the stack is `localhost`: only a narrow window makes it
// longer than the row, so the second test is the reproduction of the report
// and the first pins the rule on a long local part.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { type Fixtures, openRoom, showRoomInfo, signIn } from './flows'
import { overflowsWidth } from './layout'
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

test('a long Matrix id in the members is cut at its end, its start in view', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const room = `Long member ${stamp}`
  const member = await registerPerson(LONG_LOCALPART, `Member ${stamp}`)
  await aliceRoomWith(room, [member])
  await membersOf(fixtures, room, 360)

  await expect(
    screen.getByTestId('member').filter({ hasText: `Member ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })
  const start = `@${LONG_LOCALPART.slice(0, 12)}`
  const server = member.userId.slice(member.userId.indexOf(':'))
  expect(await isTextInView(browser, MEMBER, start, server)).toBe(true)
  // Cut once, at the end: what gives way is the end of the id
  expect(await isTextInView(browser, MEMBER, server, start)).toBe(false)
  expect(await overflowsWidth(browser)).toBe(false)
})

test('an id whose server alone is wider than the row keeps the start of its local part', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const room = `Narrow member ${stamp}`
  await aliceRoomWith(room, [])
  // So narrow that « :localhost » is wider than the line left beside the
  // picture and « Owner », as a long server in a 360 px pane with large text
  await membersOf(fixtures, room, 220)

  await expect(
    screen.getByTestId('member').filter({ hasText: '@alice:localhost' })
  ).toBeVisible({ timeout: 30_000 })
  expect(await isTextInView(browser, MEMBER, '@ali', ':localhost')).toBe(true)
  expect(await overflowsWidth(browser)).toBe(false)
})
