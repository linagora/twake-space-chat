// A call from an app Twake Chat does not support (Dxxx): the old `m.call.invite`
// of Element Web is a line in the timeline, with nothing to answer.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobSendsLegacyCallInvite, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a legacy call invite shows as a line, with no answer', async fixtures => {
  const { screen } = fixtures
  const name = `Legacy call ${String(Date.now())}`
  const roomId = await createRoom(name, 'Anchor')
  await bobSendsLegacyCallInvite(roomId)
  await signIn(fixtures)
  await openRoom(fixtures, name)

  await expect(screen.getByTestId('notice-legacyCall')).toContainText(
    'Call from an app Twake Chat does not support',
    { timeout: 30_000 }
  )
  await expect(screen.getByTestId('incoming-call')).toHaveCount(0)
})
