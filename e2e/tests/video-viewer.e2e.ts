// A video of a message opens in the viewer of Chat and plays there, with its
// controls (Clément, 2026-11-06: « on clique dessus ça ouvre le viewer dans
// Chat et je peux regarder la vidéo dans Chat »). Nightly only (D411).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const CLIP = new URL('../fixtures/clip.mp4', import.meta.url).pathname

test('a video opens in the viewer of Chat and plays there', async fixtures => {
  const { screen } = fixtures
  const name = `Viewer ${String(Date.now())}`
  await createRoom(name, 'Viewer clip')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await screen.getByTestId('composer-file').setInputFiles(CLIP)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()
  await expect(screen.getByTestId('video-play')).toBeVisible({
    timeout: 30_000
  })

  await screen.getByTestId('video-play').click()

  await expect(screen.getByTestId('image-viewer')).toBeVisible({
    timeout: 30_000
  })
  const played = (): Promise<{
    width: number
    time: number
    paused: boolean
    controls: boolean
  }> =>
    fixtures.browser.evaluate(() => {
      const v = document.querySelector<HTMLVideoElement>(
        '[data-testid="image-viewer"] video'
      )
      return {
        width: v?.videoWidth ?? 0,
        time: v?.currentTime ?? 0,
        paused: v?.paused ?? true,
        controls: v?.controls ?? false
      }
    })
  await expect
    .poll(async () => (await played()).width, { timeout: 30_000 })
    .toBeGreaterThan(0)
  await expect
    .poll(async () => (await played()).time, { timeout: 30_000 })
    .toBeGreaterThan(0)
  expect((await played()).controls).toBe(true)
})
