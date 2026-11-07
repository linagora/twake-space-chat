// A video opened in the viewer says it loads, instead of an empty dark screen
// for several seconds that looks like a bug (Clément, 2026-11-07): a progress
// indicator « Loading… » while the file comes, the still the sender gave as
// its poster, and the indicator gone once the first frame is there.
// Nightly only (D411).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReadsLastContent, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const CLIP = new URL('../fixtures/clip.mp4', import.meta.url).pathname

test('a video says it loads in the viewer until its first frame', async fixtures => {
  const { browser, screen } = fixtures
  const name = `Viewer loading ${String(Date.now())}`
  const roomId = await createRoom(name, 'Loading clip')
  // The file fetched by the page itself: neither the shared worker (D19) nor
  // the media service worker, whose requests the routes of the page miss
  await browser.addInitScript(
    'delete window.SharedWorker; delete Navigator.prototype.serviceWorker'
  )
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await screen.getByTestId('composer-file').setInputFiles(CLIP)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()
  // The sender gave a still, shown in the bubble before the press
  await expect(screen.getByTestId('video-still')).toBeVisible({
    timeout: 30_000
  })
  await expect
    .poll(
      async () =>
        typeof (
          (await bobReadsLastContent(roomId)).info as
            Record<string, unknown> | undefined
        )?.thumbnail_url,
      { timeout: 15_000 }
    )
    .toBe('string')
  const file = String((await bobReadsLastContent(roomId)).url)
  const mediaId = file.split('/').pop() ?? ''
  expect(mediaId).not.toBe('')

  // The homeserver holds the file (not its still) until released
  let release = () => {}
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  let asked = 0
  await browser.route(`**/media/download/**/${mediaId}*`, async route => {
    if (route.request.method === 'GET') {
      asked++
      await held
    }
    await route.continue()
  })
  await screen.getByTestId('video-play').click()

  const viewer = screen.getByTestId('image-viewer')
  await expect(viewer).toBeVisible({ timeout: 30_000 })
  await expect.poll(() => asked, { timeout: 30_000 }).toBeGreaterThan(0)
  await expect(
    viewer.getByRole('progressbar', { name: 'Loading…' })
  ).toBeVisible()
  // Not an empty dark screen: the still of the video shows while it loads
  await expect
    .poll(() =>
      browser.evaluate(() => {
        const root = document.querySelector('[data-testid="image-viewer"]')
        const video = root?.querySelector('video')
        const still = root?.querySelector('img')
        return (
          Boolean(video?.getAttribute('poster')) ||
          (still?.complete === true && still.naturalWidth > 0)
        )
      })
    )
    .toBe(true)

  release()
  await expect
    .poll(
      () =>
        browser.evaluate(
          () =>
            document.querySelector<HTMLVideoElement>(
              '[data-testid="image-viewer"] video'
            )?.videoWidth ?? 0
        ),
      { timeout: 30_000 }
    )
    .toBeGreaterThan(0)
  await expect(
    viewer.getByRole('progressbar', { name: 'Loading…' })
  ).toHaveCount(0, { timeout: 10_000 })
})
