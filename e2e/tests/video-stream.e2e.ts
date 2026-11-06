// An unencrypted video streams: the <video> of the viewer points at the media URL of the
// homeserver (a service worker adds the token), not at a blob. An encrypted
// one is decrypted in the page and keeps the blob.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const CLIP = new URL('../fixtures/clip.mp4', import.meta.url).pathname

const videoSource = (fixtures: {
  browser: { evaluate: <T>(fn: () => T) => Promise<T> }
}): Promise<string> =>
  fixtures.browser.evaluate(
    () =>
      document.querySelector<HTMLVideoElement>(
        '[data-testid="image-viewer"] video'
      )?.currentSrc ?? ''
  )

test('a video of an unencrypted room streams from the homeserver', async fixtures => {
  const { screen } = fixtures
  const name = `Stream ${String(Date.now())}`
  await createRoom(name, 'Stream clip')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  // The worker controls the page before the press, or the blob path is used
  await expect
    .poll(() =>
      fixtures.browser.evaluate(
        () => navigator.serviceWorker.controller !== null
      )
    )
    .toBe(true)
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
  await expect
    .poll(() =>
      fixtures.browser.evaluate(
        () =>
          document.querySelector<HTMLVideoElement>(
            '[data-testid="image-viewer"] video'
          )?.videoWidth ?? 0
      )
    )
    .toBeGreaterThan(0)
  const source = await videoSource(fixtures)
  expect(source).toContain('/_matrix/client/v1/media/download/')
  expect(source.startsWith('blob:')).toBe(false)
})

test('a video of an encrypted room still plays from a blob', async fixtures => {
  const { screen } = fixtures
  const name = `Stream sealed ${String(Date.now())}`
  await createRoom(name, 'Sealed clip', [], { encrypted: true })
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
  await expect
    .poll(
      () =>
        fixtures.browser.evaluate(
          () =>
            document.querySelector<HTMLVideoElement>(
              '[data-testid="image-viewer"] video'
            )?.videoWidth ?? 0
        ),
      { timeout: 30_000 }
    )
    .toBeGreaterThan(0)
  expect((await videoSource(fixtures)).startsWith('blob:')).toBe(true)
})
