// A screen recording (.mov) goes as m.video and plays in the viewer of Chat,
// with its caption, not as a file chip (DECISION.md, .mov as a video).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReadsLastContent, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const MOV = new URL('../fixtures/screen-recording.mov', import.meta.url)
  .pathname

test('a .mov with a caption is sent as a video and plays in the viewer', async fixtures => {
  const { screen } = fixtures
  const name = `Mov ${String(Date.now())}`
  const roomId = await createRoom(name, 'Show me the recording')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  await screen.getByTestId('composer-file').setInputFiles(MOV)
  // The dialog shows a frame of it before it goes
  const frame = screen
    .getByTestId('attachment-dialog')
    .getByTestId('attachment-video')
  await expect(frame).toBeVisible()
  await expect
    .poll(() =>
      fixtures.browser.evaluate(
        () =>
          document.querySelector<HTMLVideoElement>(
            '[data-testid="attachment-dialog"] video'
          )?.videoWidth ?? 0
      )
    )
    .toBeGreaterThan(0)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()

  const preview = screen.getByTestId('video-preview')
  await expect(preview.getByTestId('video-play')).toBeVisible({
    timeout: 30_000
  })
  await preview.getByTestId('video-play').click()
  await expect(screen.getByTestId('image-viewer')).toBeVisible({
    timeout: 30_000
  })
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

  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 15_000 })
    .toMatchObject({
      msgtype: 'm.video',
      body: 'screen-recording.mov',
      info: { mimetype: 'video/quicktime' }
    })
})

test('a video folded to the corner stays when the chat changes, until closed', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const name = `Corner ${stamp}`
  const other = `Corner other ${stamp}`
  await createRoom(name, 'Corner clip')
  await createRoom(other, 'Elsewhere')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await screen.getByTestId('composer-file').setInputFiles(MOV)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()
  await expect(screen.getByTestId('video-preview')).toBeVisible({
    timeout: 30_000
  })

  // Played in the viewer, then folded: the clip is one second long, so the
  // corner one loops to still be playing after the switch
  await screen.getByTestId('video-play').click()
  const viewer = screen.getByTestId('image-viewer')
  await expect(viewer).toBeVisible({ timeout: 30_000 })
  await expect
    .poll(
      () =>
        fixtures.browser.evaluate(() => {
          const v = document.querySelector('[data-testid="image-viewer"] video')
          if (!(v instanceof HTMLVideoElement) || v.readyState < 1) return false
          v.muted = true
          void v.play()
          return true
        }),
      { timeout: 30_000 }
    )
    .toBe(true)
  await viewer.getByTestId('video-viewer-compact').click()
  await expect(viewer).toBeHidden()
  await expect(screen.getByTestId('video-mini')).toBeVisible()
  await fixtures.browser.evaluate(() => {
    const v = document.querySelector(
      '[data-testid="video-mini"] video'
    ) as HTMLVideoElement
    v.loop = true
    v.muted = true
  })

  const mini = (): Promise<{ t: number; paused: boolean }> =>
    fixtures.browser.evaluate(() => {
      const v = document.querySelector(
        '[data-testid="video-mini"] video'
      ) as HTMLVideoElement
      return { t: v.currentTime, paused: v.paused }
    })
  await openRoom(fixtures, other)
  await expect(screen.getByTestId('video-mini')).toBeVisible()
  // Still playing after the switch: the time moves on and it is not paused
  const before = await mini()
  await expect.poll(async () => (await mini()).t).toBeGreaterThan(before.t)
  expect((await mini()).paused).toBe(false)

  await screen.getByTestId('video-back').click()
  await expect(screen.getByTestId('video-mini')).toBeHidden()
})

test('a video is downloaded when played, not when it scrolls by', async fixtures => {
  const { screen } = fixtures
  const name = `Lazy ${String(Date.now())}`
  await createRoom(name, 'Lazy clip')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await screen.getByTestId('composer-file').setInputFiles(MOV)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()

  // Shown with its play button and duration; no <video>, so no file in
  // memory (the download runs in the shared worker, out of reach of the page)
  await expect(screen.getByTestId('video-play')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('video-duration')).toBeVisible()
  const count = (): Promise<number> =>
    fixtures.browser.evaluate(() => document.querySelectorAll('video').length)
  expect(await count()).toBe(0)
  await screen.getByTestId('video-play').click()
  await expect(screen.getByTestId('image-viewer')).toBeVisible({
    timeout: 30_000
  })
  await expect
    .poll(
      () =>
        fixtures.browser.evaluate(() => {
          const v = document.querySelector('[data-testid="image-viewer"] video')
          return v instanceof HTMLVideoElement ? v.videoWidth : 0
        }),
      { timeout: 30_000 }
    )
    .toBeGreaterThan(0)
})
