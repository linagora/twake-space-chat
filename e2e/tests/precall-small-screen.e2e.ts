// The round buttons over the camera tile of the screen before a call on a
// small screen: Microphone and Camera at the bottom centre, « Background » at
// the bottom right, as on a wide screen but smaller, never over one another.
// Written for the nightly run (D616), not run.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn, startCall } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

interface Box {
  left: number
  right: number
  top: number
  bottom: number
  width: number
}

const TESTIDS = ['microphone', 'camera', 'background'] as const

test('on a phone, the buttons over the camera tile keep their places, smaller, without overlapping', async ({
  app,
  browser,
  screen
}) => {
  const name = `Precall small ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await browser.setViewport({ width: 360, height: 740 })
  await startCall({ screen })
  await expect(screen.getByTestId('precall-preview')).toBeVisible()
  await expect(screen.getByTestId('precall-background')).toBeVisible()

  const boxes = await browser.evaluate(() => {
    const rect = (testId: string): Box | null => {
      const element = document.querySelector(`[data-testid="${testId}"]`)
      if (element === null) return null
      const { left, right, top, bottom, width } =
        element.getBoundingClientRect()
      return { left, right, top, bottom, width }
    }
    return {
      tile: rect('precall-preview'),
      microphone: rect('precall-microphone'),
      camera: rect('precall-camera'),
      background: rect('precall-background')
    }
  })
  const { tile, microphone, camera, background } = boxes
  if (!tile || !microphone || !camera || !background) {
    throw new Error('the tile or one of its buttons is not drawn')
  }
  const buttons = { microphone, camera, background }

  // Inside the tile, and big enough to touch (24 px, WCAG 2.2 target size)
  for (const id of TESTIDS) {
    const box = buttons[id]
    expect(box.left, `${id} left`).toBeGreaterThanOrEqual(tile.left)
    expect(box.right, `${id} right`).toBeLessThanOrEqual(tile.right)
    expect(box.top, `${id} top`).toBeGreaterThanOrEqual(tile.top)
    expect(box.bottom, `${id} bottom`).toBeLessThanOrEqual(tile.bottom)
    expect(box.width, `${id} width`).toBeGreaterThanOrEqual(24)
  }

  // No two buttons intersect
  const intersect = (a: Box, b: Box): boolean =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  expect(intersect(microphone, camera), 'microphone / camera').toBe(false)
  expect(intersect(camera, background), 'camera / background').toBe(false)
  expect(intersect(microphone, background), 'microphone / background').toBe(
    false
  )

  // Same places as on a wide screen: the pair centred on the tile (1 px for
  // rounding), the background to the right of the camera, all in its lower half
  const middle = (tile.left + tile.right) / 2
  const pairMiddle = (microphone.left + camera.right) / 2
  expect(Math.abs(pairMiddle - middle)).toBeLessThanOrEqual(1)
  expect(microphone.right).toBeLessThanOrEqual(camera.left)
  expect(background.left).toBeGreaterThanOrEqual(camera.right)
  expect(microphone.top).toBeGreaterThanOrEqual((tile.top + tile.bottom) / 2)
  expect(background.top).toBeGreaterThanOrEqual((tile.top + tile.bottom) / 2)

  await browser.setViewport({ width: 1280, height: 720 })
})
