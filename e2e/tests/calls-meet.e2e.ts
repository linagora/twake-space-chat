import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { bobJoinsTheCall } from './callBob'
import { signIn } from './flows'
import { createRoom } from './rooms'

// The calls through ToM and Meet (DECISION.md D30): what Meet does in a
// call beyond the media (recording, captions, transcription, raised hands),
// and what stays of the call itself (encrypted direct rooms, two devices).

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

/**
 * Alice joins the call of the room from the e2e browser, without a
 * microphone. `people` are already in it (the button counts people, not
 * devices); `tiles` is what the grid shows once she is in.
 */
async function aliceJoins(
  fixtures: Parameters<Parameters<typeof test>[2]>[0],
  roomId: string,
  people: number,
  tiles = people + 1
): Promise<void> {
  const { app, screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 120_000
  })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  const start = screen.getByTestId('start-call')
  await expect(start).toHaveAttribute(
    'aria-label',
    new RegExp(`Join the call \\(${String(people)} `),
    { timeout: 30_000 }
  )
  await start.click()
  await screen.getByTestId('call-microphone-switch').click()
  await screen.getByTestId('join-call').click()
  await expect(screen.getByTestId('call-tile')).toHaveCount(tiles, {
    timeout: 30_000
  })
}

test(
  'in a channel, Meet records the call, captions it, and shows the raised hands',
  { timeout: 300_000 },
  async fixtures => {
    const { app, browser, screen } = fixtures
    const stamp = String(Date.now())
    const roomId = await createRoom(`Meet ${stamp}`, 'Shall we record?')
    const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
    try {
      await aliceJoins(fixtures, roomId, 1)
      // A channel is in the clear (D17): Meet reads the media
      await expect(screen.getByTestId('call-stage')).toHaveAttribute(
        'data-encrypted',
        'false'
      )

      // A raised hand: Meet marks the participant, everyone sees it
      await screen.getByTestId('call-hand').click()
      await expect(screen.getByTestId('call-hand')).toHaveAttribute(
        'aria-pressed',
        'true',
        { timeout: 30_000 }
      )
      // Bob sees the hand on Alice's tile (named by her id until her
      // profile is loaded)
      await expect
        .poll(() => bob.hands().some(name => name.includes('alice')), {
          timeout: 30_000
        })
        .toBe(true)
      await screen.getByTestId('call-hand').click()
      await expect.poll(() => bob.hands(), { timeout: 30_000 }).toEqual([])

      // The captions and the transcription: Meet accepts them (no speech
      // engine in this stack: what they would show is tested apart)
      await screen.getByTestId('call-subtitles').click()
      await expect(screen.getByTestId('call-subtitles')).toHaveAttribute(
        'aria-pressed',
        'true',
        { timeout: 30_000 }
      )
      await screen.getByTestId('call-transcription').click()
      await expect(screen.getByTestId('call-transcription')).toHaveAttribute(
        'aria-pressed',
        'true',
        { timeout: 30_000 }
      )
      await expect(screen.getByTestId('call-error')).toHaveCount(0)

      // The recording: the badge comes from the call server, Bob sees it too
      await screen.getByTestId('call-record').click()
      await expect(screen.getByTestId('call-recording')).toBeVisible({
        timeout: 60_000
      })
      await expect.poll(() => bob.recording(), { timeout: 60_000 }).toBe(true)

      // The call screen passes axe with every control of Meet
      await expectNoAxeViolations(browser)

      await screen.getByTestId('call-record').click()
      await expect(screen.getByTestId('call-recording')).toHaveCount(0, {
        timeout: 60_000
      })
      await expect.poll(() => bob.recording(), { timeout: 60_000 }).toBe(false)

      await screen.getByTestId('leave-call').click()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
    } finally {
      bob.stop()
    }
  }
)

test(
  'in an encrypted direct room the call is held, and Meet offers nothing',
  { timeout: 300_000 },
  async fixtures => {
    const { app, browser, screen } = fixtures
    const stamp = String(Date.now())
    const roomId = await createRoom(`Private ${stamp}`, 'Just us', [], {
      encrypted: true
    })
    const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
    try {
      await aliceJoins(fixtures, roomId, 1)
      await expect.poll(() => bob.tiles(), { timeout: 30_000 }).toBe(2)

      // Bob's media is decrypted with the key MatrixRTC shared for his
      // device (the identity ToM and Meet minted): frames of his camera are
      // decoded, his sound flows. With a wrong key, neither would
      await expect
        .poll(
          () =>
            browser.evaluate(() =>
              [...document.querySelectorAll('[data-testid="call-tile"]')].some(
                tile => {
                  const video = tile.querySelector('video')
                  return (
                    tile.textContent?.includes('bob') === true &&
                    video !== null &&
                    video.videoWidth > 0
                  )
                }
              )
            ),
          { timeout: 30_000 }
        )
        .toBe(true)
      await expect
        .poll(
          () =>
            browser.evaluate(() =>
              [...document.querySelectorAll('audio')].some(
                element => !element.paused && element.readyState >= 2
              )
            ),
          { timeout: 30_000 }
        )
        .toBe(true)

      // The media is end-to-end encrypted: Meet could not read it (D-c)
      await expect(screen.getByTestId('call-stage')).toHaveAttribute(
        'data-encrypted',
        'true'
      )
      await expect(screen.getByTestId('call-record')).toHaveCount(0)
      await expect(screen.getByTestId('call-hand')).toHaveCount(0)
      await expect(screen.getByTestId('call-microphone')).toBeVisible()

      await screen.getByTestId('leave-call').click()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
    } finally {
      bob.stop()
    }
  }
)

test(
  'one person from two devices stays in the call twice',
  { timeout: 300_000 },
  async fixtures => {
    const { app, screen } = fixtures
    const stamp = String(Date.now())
    const roomId = await createRoom(`Devices ${stamp}`, 'From two devices')
    const laptop = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
    const phone = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
    try {
      // Two devices, one person: the button counts people, the grid devices
      await aliceJoins(fixtures, roomId, 1, 3)
      // Nobody is thrown out for the other device of the same person
      await new Promise(resolve => setTimeout(resolve, 5_000))
      expect(laptop.tiles()).toBe(3)
      expect(phone.tiles()).toBe(3)

      await screen.getByTestId('leave-call').click()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
    } finally {
      laptop.stop()
      phone.stop()
    }
  }
)
