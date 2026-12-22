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

test('a .mov with a caption is sent as a video and plays in the viewer', async ({
  app,
  browser,
  screen
}) => {
  const name = `Mov ${String(Date.now())}`
  const roomId = await createRoom(name, 'Show me the recording')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('composer-file').setInputFiles(MOV)
  const frame = screen.getByTestId('composer-attachment').locator('video')
  await expect(frame).toBeVisible()
  await expect
    .poll(() =>
      browser.evaluate(
        () =>
          document.querySelector<HTMLVideoElement>(
            '[data-testid="composer-attachment"] video'
          )?.videoWidth ?? 0
      )
    )
    .toBeGreaterThan(0)
  await screen.getByTestId('composer-send').click()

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
        browser.evaluate(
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

test('a video folded to the corner stays when the chat changes, until closed', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Corner ${stamp}`
  const other = `Corner other ${stamp}`
  await createRoom(name, 'Corner clip')
  await createRoom(other, 'Elsewhere')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen.getByTestId('composer-file').setInputFiles(MOV)
  await screen.getByTestId('composer-send').click()
  await expect(screen.getByTestId('video-preview')).toBeVisible({
    timeout: 30_000
  })

  await screen.getByTestId('video-play').click()
  const viewer = screen.getByTestId('image-viewer')
  await expect(viewer).toBeVisible({ timeout: 30_000 })
  await expect
    .poll(
      () =>
        browser.evaluate(() => {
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
  await browser.evaluate(() => {
    const v = document.querySelector(
      '[data-testid="video-mini"] video'
    ) as HTMLVideoElement
    v.loop = true
    v.muted = true
  })

  const mini = (): Promise<{ t: number; paused: boolean }> =>
    browser.evaluate(() => {
      const v = document.querySelector(
        '[data-testid="video-mini"] video'
      ) as HTMLVideoElement
      return { t: v.currentTime, paused: v.paused }
    })
  await openRoom({ screen }, other)
  await expect(screen.getByTestId('video-mini')).toBeVisible()
  const before = await mini()
  await expect.poll(async () => (await mini()).t).toBeGreaterThan(before.t)
  expect((await mini()).paused).toBe(false)

  await screen.getByTestId('video-back').click()
  await expect(screen.getByTestId('video-mini')).toBeHidden()
})

test('a video is downloaded when played, not when it scrolls by', async ({
  app,
  browser,
  screen
}) => {
  const name = `Lazy ${String(Date.now())}`
  await createRoom(name, 'Lazy clip')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen.getByTestId('composer-file').setInputFiles(MOV)
  await screen.getByTestId('composer-send').click()

  await expect(screen.getByTestId('video-play')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('video-duration')).toBeVisible()
  const count = (): Promise<number> =>
    browser.evaluate(() => document.querySelectorAll('video').length)
  expect(await count()).toBe(0)
  await screen.getByTestId('video-play').click()
  await expect(screen.getByTestId('image-viewer')).toBeVisible({
    timeout: 30_000
  })
  await expect
    .poll(
      () =>
        browser.evaluate(() => {
          const v = document.querySelector('[data-testid="image-viewer"] video')
          return v instanceof HTMLVideoElement ? v.videoWidth : 0
        }),
      { timeout: 30_000 }
    )
    .toBeGreaterThan(0)
})
