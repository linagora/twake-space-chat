import { test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { createRoom } from './rooms'

// The info pane is a 360 px column beside the conversation, never the whole
// screen; where the conversation would be crushed it floats over it (D220)
for (const [width, height, floats] of [
  [1280, 720, false],
  [1024, 768, true]
] as const) {
  test(`the info pane keeps its width at ${String(width)} px`, async ({
    app,
    browser,
    screen
  }) => {
    const stamp = String(Date.now())
    await browser.setViewport({ width, height })
    await createRoom(`Pane ${stamp}`, 'Beside the pane')
    await signIn({ app, browser, screen })
    await openRoom({ screen }, `Pane ${stamp}`)
    await showRoomInfo({ screen })
    await expect(screen.getByTestId('info-panel')).toBeVisible()
    // Past its arrival motion
    await browser.evaluate(
      () => new Promise(resolve => setTimeout(resolve, 400))
    )

    const panel = await screen.getByTestId('info-panel').boundingBox()
    const timeline = await screen.getByTestId('timeline').boundingBox()
    expect(Math.round(panel!.width)).toBe(360)
    if (floats) {
      // Over the conversation, flush with the right edge
      expect(Math.round(panel!.x + panel!.width)).toBe(width)
    } else {
      expect(panel!.x).toBeGreaterThanOrEqual(timeline!.x + timeline!.width - 1)
      expect(timeline!.width).toBeGreaterThanOrEqual(360)
    }
    await expectNoAxeViolations(browser)

    if (floats) {
      await browser.keyboard.press('Escape')
      await expect(screen.getByTestId('info-panel')).toHaveCount(0)
    }
  })
}
