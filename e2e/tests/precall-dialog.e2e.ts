// The screen before a call, laid out as the pre-join of Meet (need of
// 2026-11-16, layout asked on 2026-11-21): the room name as its title, a large
// 16:9 camera tile with the microphone and camera switches drawn over it (both
// on by default), the device pickers in one row under it (stacked on a phone),
// a camera preview that never outlives the screen, « Cancel ». Chromium of the
// test stack has a fake camera. Written for the nightly run (D616), not run.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { type Fixtures, openRoom, signIn, startCall } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  // A test that joined with the camera off kept that choice (need of
  // 2026-11-22): the other tests open on the camera, leave nothing kept
  await browser.evaluate(() => {
    localStorage.removeItem('twake-chat:pre-call-camera')
  })
  await expectNoAxeViolations(browser)
})

/** The video of the tile plays a picture. */
const previewPlays = ({
  browser
}: Pick<Fixtures, 'browser'>): Promise<boolean> =>
  browser.evaluate(() => {
    const video = document.querySelector<HTMLVideoElement>(
      '[data-testid="precall-preview"] video'
    )
    return video !== null && video.videoWidth > 0
  })

/** Where the tile, its switches and the pickers are drawn. */
const layout = ({
  browser
}: Pick<Fixtures, 'browser'>): Promise<{
  ratio: number
  switchesInTile: boolean
  pickerTops: number[]
  pickersUnderTile: boolean
}> =>
  browser.evaluate(() => {
    const box = (selector: string): DOMRect | undefined =>
      document.querySelector(selector)?.getBoundingClientRect()
    const tile = box('[data-testid="precall-preview"]')
    const pickers = [
      ...document.querySelectorAll('[data-testid^="call-device-picker-"]')
    ].map(picker => picker.getBoundingClientRect())
    const isInTile = (selector: string): boolean => {
      const rect = box(selector)
      return (
        tile !== undefined &&
        rect !== undefined &&
        rect.left >= tile.left &&
        rect.right <= tile.right &&
        rect.top >= tile.top &&
        rect.bottom <= tile.bottom &&
        // Over its bottom half
        rect.top >= tile.top + tile.height / 2
      )
    }
    return {
      ratio: tile ? tile.width / tile.height : 0,
      switchesInTile:
        isInTile('[data-testid="precall-microphone"]') &&
        isInTile('[data-testid="precall-camera"]'),
      pickerTops: pickers.map(rect => Math.round(rect.top)),
      pickersUnderTile:
        tile !== undefined && pickers.every(rect => rect.top >= tile.bottom)
    }
  })

test('the screen before a call: room name, camera shown in a 16:9 tile with its switches, pickers in a row, preview dies with the screen', async ({
  app,
  browser,
  screen
}) => {
  const name = `Precall ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await startCall({ screen })
  const dialog = screen.getByTestId('pre-call-dialog')
  const tile = screen.getByTestId('precall-preview')
  await expect(dialog.getByText(name, { exact: true })).toBeVisible()
  await expect(screen.getByTestId('join-call')).toHaveText('Call')
  // Both on when the screen opens, and no name asked
  await expect(
    tile.getByRole('button', { name: 'Microphone', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(
    tile.getByRole('button', { name: 'Camera', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(dialog.getByRole('textbox')).toHaveCount(0)

  // The camera shows by itself
  await expect
    .poll(() => previewPlays({ browser }), { timeout: 15_000 })
    .toBe(true)
  // A 16:9 tile, the switches over its bottom, the pickers in one row under it
  const wide = await layout({ browser })
  expect(Math.abs(wide.ratio - 16 / 9)).toBeLessThan(0.05)
  expect(wide.switchesInTile).toBe(true)
  expect(wide.pickersUnderTile).toBe(true)
  expect(wide.pickerTops.length).toBeGreaterThan(1)
  expect(new Set(wide.pickerTops).size).toBe(1)
  await expectNoAxeViolations(browser)

  // On a phone the pickers are stacked, the tile keeps its shape
  await browser.setViewport({ width: 390, height: 844 })
  const narrow = await layout({ browser })
  expect(new Set(narrow.pickerTops).size).toBe(narrow.pickerTops.length)
  expect(Math.abs(narrow.ratio - 16 / 9)).toBeLessThan(0.05)
  expect(narrow.switchesInTile).toBe(true)
  expect(
    await browser.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
  await expectNoAxeViolations(browser)
  await browser.setViewport({ width: 1280, height: 720 })

  // Camera off: the tile stays and says so; on again: the picture is back
  await tile.getByRole('button', { name: 'Camera', exact: true }).click()
  await expect(tile).toBeVisible()
  await expect(tile.getByText('Camera off')).toBeVisible()
  await tile.getByRole('button', { name: 'Camera', exact: true }).click()
  await expect
    .poll(() => previewPlays({ browser }), { timeout: 15_000 })
    .toBe(true)

  const captured = await browser.evaluate(() => {
    const video = document.querySelector<HTMLVideoElement>(
      '[data-testid="precall-preview"] video'
    )
    const tracks = (video?.srcObject as MediaStream | null)?.getTracks() ?? []
    ;(
      window as unknown as { previewTracks: MediaStreamTrack[] }
    ).previewTracks = tracks
    return tracks.filter(track => track.readyState === 'live').length
  })
  expect(captured).toBeGreaterThan(0)

  // « Cancel » leaves, and no light stays on
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  expect(
    await browser.evaluate(() =>
      (
        window as unknown as { previewTracks: MediaStreamTrack[] }
      ).previewTracks.every(track => track.readyState === 'ended')
    )
  ).toBe(true)
})

test('the call starts with the camera on unless switched off, and the preview is out once in it', async ({
  app,
  browser,
  screen
}) => {
  const name = `Precall join ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await startCall({ screen })
  await expect(screen.getByTestId('precall-camera')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await screen.getByTestId('join-call').click()

  await expect(screen.getByTestId('call-tile')).toHaveCount(1, {
    timeout: 30_000
  })
  await expect(screen.getByTestId('call-camera')).toHaveAttribute(
    'aria-pressed',
    'true',
    { timeout: 15_000 }
  )
  await expect(screen.getByTestId('pre-call-dialog')).toHaveCount(0)
  await expectNoAxeViolations(browser)
})

test('the camera switched off in the screen before the call stays off in the call', async ({
  app,
  browser,
  screen
}) => {
  const name = `Precall no camera ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await startCall({ screen })
  await screen.getByTestId('precall-camera').click()
  await expect(screen.getByTestId('precall-camera')).toHaveAttribute(
    'aria-pressed',
    'false'
  )
  await screen.getByTestId('join-call').click()

  await expect(screen.getByTestId('call-tile')).toHaveCount(1, {
    timeout: 30_000
  })
  await expect(screen.getByTestId('call-camera')).toHaveAttribute(
    'aria-pressed',
    'false'
  )
})

// Need of 2026-11-22: the camera switch opens as the previous meeting left
// it, kept by the browser (`twake-chat:pre-call-camera`).
test('the camera switched off for a call is off on the screen before the next one', async ({
  app,
  browser,
  screen
}) => {
  const name = `Precall kept ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await startCall({ screen })
  await screen.getByTestId('precall-camera').click()
  await expect(screen.getByTestId('precall-camera')).toHaveAttribute(
    'aria-pressed',
    'false'
  )
  await screen.getByTestId('join-call').click()
  await expect(screen.getByTestId('call-tile')).toHaveCount(1, {
    timeout: 30_000
  })

  await screen.getByTestId('leave-call').click()
  await expect(screen.getByTestId('call-stage')).toHaveCount(0)

  // The next meeting: off as it was left, the tile says so, nothing refused
  await startCall({ screen })
  const dialog = screen.getByTestId('pre-call-dialog')
  const tile = screen.getByTestId('precall-preview')
  await expect(dialog).toBeVisible()
  await expect(screen.getByTestId('precall-camera')).toHaveAttribute(
    'aria-pressed',
    'false'
  )
  await expect(screen.getByTestId('precall-camera')).toBeEnabled()
  await expect(tile.getByText('Camera off')).toBeVisible()
  await expect(dialog.getByText('Camera access was refused')).toHaveCount(0)
  expect(await previewPlays({ browser })).toBe(false)
  await expectNoAxeViolations(browser)
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
})

test('a camera the browser refuses: the tile stays, the switch is disabled and says why', async ({
  app,
  browser,
  screen
}) => {
  const name = `Precall no access ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await browser.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('Denied', 'NotAllowedError'))
  })

  await startCall({ screen })

  const dialog = screen.getByTestId('pre-call-dialog')
  await expect(dialog.getByText('Camera access was refused')).toBeVisible()
  await expect(screen.getByTestId('precall-preview')).toBeVisible()
  await expect(screen.getByTestId('precall-camera')).toBeDisabled()
  await expect(screen.getByTestId('join-call')).toBeEnabled()
})

test('a microphone the browser refuses does not stop the call: it is joined listen-only and a toast says it', async ({
  app,
  browser,
  screen
}) => {
  const name = `Precall refused ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await startCall({ screen })

  await browser.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('Denied', 'NotAllowedError'))
  })
  await screen.getByTestId('join-call').click()

  await expect(screen.getByTestId('call-tile')).toHaveCount(1, {
    timeout: 30_000
  })
  await expect(screen.getByTestId('pre-call-dialog')).toHaveCount(0)
  await expect(
    screen.getByText(
      'The microphone or the camera could not be opened. Check the permissions of the browser.'
    )
  ).toBeVisible()
  await expect(screen.getByTestId('call-microphone')).toHaveAttribute(
    'aria-pressed',
    'false'
  )
  await expectNoAxeViolations(browser)
})
