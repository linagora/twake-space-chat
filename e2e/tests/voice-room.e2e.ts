// A voice room (DECISION.md D61, CAL-02): a room whose call is always open.
// Its row of the list shows who is in it and joins or leaves with one press;
// nobody is rung. The media is the fake one of the browsers of the suite
// (tests/fake-media.js, Bob's flags): what is checked is the signalling and
// the list, not the quality of the sound.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { bobJoinsTheCall } from './callBob'
import { signIn } from './flows'
import {
  aliceInvitesBob,
  bobReadsRoomType,
  createRoom,
  findRoomId
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test(
  'alice creates a voice room, sees bob in its row, joins and leaves from it',
  { timeout: 300_000 },
  async fixtures => {
    const { app, screen } = fixtures
    const name = `Lounge ${String(Date.now())}`
    // Its rings are under test: no « Do not disturb »
    await signIn(fixtures, 'alice', { rings: true })

    // No longer offered by the « New » menu (D107), its page stays
    await screen.getByTestId('create-room').click()
    await expect(screen.getByTestId('create-group')).toBeVisible()
    await expect(screen.getByTestId('create-voice')).toHaveCount(0)
    await fixtures.browser.keyboard.press('Escape')
    await app.open('/new/voice')
    await screen.getByTestId('create-name').fill(name)
    await screen.getByTestId('create-submit').click()
    // The room exists once the page has given way to it
    await expect(screen.getByTestId('create-submit')).toHaveCount(0)
    const roomId = await findRoomId(name)
    await aliceInvitesBob(roomId)
    expect(await bobReadsRoomType(roomId)).toBe('app.twake.chat.voice_room')

    const row = screen
      .getByTestId('room-row')
      .filter({ has: screen.getByText(name, { exact: true }) })
    await expect(row.getByTestId('voice-participants')).toContainText(
      'nobody in it',
      { timeout: 30_000 }
    )
    await expect(row).toHaveAttribute('aria-pressed', 'false')

    // Bob goes in from his own client: no ring, whatever the way he joins
    const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
    try {
      await expect(row.getByTestId('voice-participants')).toContainText(
        'In the room: bob',
        { timeout: 30_000 }
      )
      await expect(screen.getByTestId('incoming-call')).toHaveCount(0)

      // One press on the row: Alice is in, audio first (the camera is off)
      await row.click()
      await expect(screen.getByTestId('call-tile')).toHaveCount(2, {
        timeout: 30_000
      })
      await expect(screen.getByTestId('call-camera')).toHaveAttribute(
        'aria-pressed',
        'false'
      )
      await expect.poll(() => bob.tiles(), { timeout: 30_000 }).toBe(2)

      // The call folds the list; it comes back on demand, the row says she is in
      await screen.getByTestId('fold-list').click()
      await expect(row).toHaveAttribute('aria-pressed', 'true', {
        timeout: 30_000
      })
      await expect(row.getByTestId('voice-participants')).toContainText('bob', {
        timeout: 30_000
      })
      await expect(row.getByTestId('voice-participants')).toContainText('alice')

      // Another press leaves
      await row.click()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0, {
        timeout: 30_000
      })
      await expect(row).toHaveAttribute('aria-pressed', 'false', {
        timeout: 30_000
      })
      await expect(row.getByTestId('voice-participants')).toContainText(
        'In the room: bob'
      )
      await expect(row.getByTestId('voice-participants')).not.toContainText(
        'alice'
      )
    } finally {
      bob.stop()
    }
  }
)

test('the voice row text is as small as the preview of a group (#466)', async fixtures => {
  const { app, screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Group ${stamp}`, 'Hello there')
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open('/new/voice')
  await screen.getByTestId('create-name').fill(`Quiet ${stamp}`)
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByTestId('create-submit')).toHaveCount(0)

  const rowOf = (name: string) =>
    screen
      .getByTestId('room-row')
      .filter({ has: screen.getByText(name, { exact: true }) })
  const voice = rowOf(`Quiet ${stamp}`).getByTestId('voice-participants')
  await expect(voice).toContainText('nobody in it', { timeout: 30_000 })
  const preview = rowOf(`Group ${stamp}`).getByTestId('room-preview')
  await expect(preview).toBeVisible({ timeout: 30_000 })
  // Computed in the page: the font sizes of the two texts
  const sizes = await fixtures.browser.evaluate(() => {
    const size = (selector: string, text: string): string | undefined => {
      const row = [
        ...document.querySelectorAll('[data-testid="room-row"]')
      ].find(candidate => candidate.textContent.includes(text))
      const node = row?.querySelector(selector)
      return node ? getComputedStyle(node).fontSize : undefined
    }
    return [
      size(
        '[data-testid="voice-participants"] p, [data-testid="voice-participants"] span',
        'Quiet'
      ),
      size('[data-testid="room-preview"]', 'Group')
    ]
  })
  expect(sizes[0]).toBeDefined()
  expect(sizes[0]).toBe(sizes[1])
})
