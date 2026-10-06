import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

/**
 * Bob, in a process of his own (tests/bob-in-a-call.mjs): the e2e browser has
 * one tab and no fake microphone. Resolves once Bob is in the call;
 * `tiles` is what he sees, as he last said.
 */
function bobJoinsTheCall(
  baseUrl: string,
  roomId: string
): Promise<{ tiles: () => number; stop: () => void }> {
  const bob = spawn(
    process.execPath,
    [
      fileURLToPath(new URL('bob-in-a-call.mjs', import.meta.url)),
      baseUrl,
      roomId
    ],
    {
      stdio: ['ignore', 'pipe', 'inherit'],
      // Not the environment of the e2e worker: with it, Bob's browser never
      // got past the sign-in (seen; run from a shell, the same script joins)
      env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' }
    }
  )
  let tiles = 0
  return new Promise((resolve, reject) => {
    createInterface({ input: bob.stdout }).on('line', line => {
      if (line === 'JOINED') {
        resolve({
          tiles: () => tiles,
          stop: () => {
            bob.kill('SIGTERM')
          }
        })
      } else if (line.startsWith('TILES ')) {
        tiles = Number(line.slice('TILES '.length))
      } else if (line.startsWith('FAILED')) {
        reject(new Error(`Bob: ${line}`))
      }
    })
    bob.on('exit', code => {
      reject(new Error(`Bob left with code ${String(code)}`))
    })
  })
}

test(
  'two people hold a call: each sees the other, and Bob is heard',
  { timeout: 300_000 },
  async fixtures => {
    const { app, browser, screen } = fixtures
    const stamp = String(Date.now())
    const roomId = await createRoom(`Call ${stamp}`, 'Call me when you can')
    const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
    try {
      await signIn(fixtures)
      await expect(screen.getByTestId('room-list')).toBeVisible({
        timeout: 120_000
      })
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)

      // The call goes on: the button says how many are in it
      const start = screen.getByTestId('start-call')
      await expect(start).toHaveAttribute('aria-label', /Join the call \(1 /, {
        timeout: 30_000
      })
      await start.click()
      // This browser has no microphone: Alice listens, without one
      await screen.getByTestId('call-microphone-switch').click()
      await screen.getByTestId('join-call').click()

      await expect(screen.getByTestId('call-tile')).toHaveCount(2, {
        timeout: 30_000
      })
      // Bob's camera shows in his tile
      await expect
        .poll(
          () =>
            browser.evaluate(() =>
              [...document.querySelectorAll('[data-testid="call-tile"]')].some(
                tile =>
                  tile.textContent?.includes('bob') === true &&
                  tile.querySelector('video') !== null
              )
            ),
          { timeout: 30_000 }
        )
        .toBe(true)
      // Bob's voice plays: a hidden audio element with data flowing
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
      // And Bob sees Alice arrive
      await expect.poll(() => bob.tiles(), { timeout: 30_000 }).toBe(2)

      // The call screen itself passes axe, in the middle of the call
      await expectNoAxeViolations(browser)

      await screen.getByTestId('leave-call').click()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
    } finally {
      bob.stop()
    }
  }
)
