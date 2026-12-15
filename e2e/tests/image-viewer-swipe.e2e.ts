// The viewer of the images on a phone (Emil skills audit, 2026-12-03,
// mobile-native and gestures): the two arrows no longer take width from the
// picture, a horizontal swipe on it goes to the next or the previous one
// (a vertical move and a pinch do nothing), the arrows and the keys still
// work, and the viewer keeps clear of the notch and the home bar. The runner
// has no finger: `touch.ts` makes the page answer as a phone, the swipe is
// sent as the pointer events a finger makes.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn, type Fixtures } from './flows'
import { createRoom } from './rooms'
import { asksForSafeArea, emulateTouchScreen } from './touch'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

/** A finger from (`fromX`, `fromY`) to (`toX`, `toY`) on the picture shown. */
async function swipe(
  { browser }: Pick<Fixtures, 'browser'>,
  [fromX, fromY]: [number, number],
  [toX, toY]: [number, number]
): Promise<void> {
  await browser.evaluate(
    async ([x0, y0, x1, y1]) => {
      const target = document.querySelector('[data-testid="image-viewer"] img')
      if (!target) throw new Error('no picture in the viewer')
      const at = (type: string, x: number, y: number): void => {
        target.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerType: 'touch',
            pointerId: 1,
            isPrimary: true,
            clientX: x,
            clientY: y
          })
        )
      }
      at('pointerdown', x0 as number, y0 as number)
      for (const step of [0.25, 0.5, 0.75, 1]) {
        at(
          'pointermove',
          (x0 as number) + ((x1 as number) - (x0 as number)) * step,
          (y0 as number) + ((y1 as number) - (y0 as number)) * step
        )
        await new Promise(resolve => setTimeout(resolve, 16))
      }
      at('pointerup', x1 as number, y1 as number)
      return true
    },
    [fromX, fromY, toX, toY]
  )
}

test('on a touch screen a swipe on the picture steps through the images, and the arrows leave it its width', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Swipe ${stamp}`, 'Two photos')
  await emulateTouchScreen({ browser })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Swipe ${stamp}`)
  for (const caption of ['First photo', 'Second photo']) {
    await screen
      .getByTestId('composer-file')
      .setInputFiles(new URL('../fixtures/photo.png', import.meta.url).pathname)
    await screen.getByTestId('composer-input').fill(caption)
    await screen.getByTestId('composer-send').click()
    await expect(
      screen.getByTestId('image-preview').getByRole('img', { name: caption })
    ).toBeVisible({ timeout: 30_000 })
  }
  await screen.getByTestId('image-preview').last().click()
  const viewer = screen.getByTestId('image-viewer')
  await expect(viewer).toContainText('2 of 2')

  // The arrows float over the picture: the middle row is as wide as the screen
  const widths = await browser.evaluate(() => ({
    row: document
      .querySelector('[data-testid="image-viewer-backdrop"] > div')
      ?.getBoundingClientRect().width,
    screen: window.innerWidth
  }))
  expect(widths.row).toBeGreaterThanOrEqual(widths.screen - 2)

  // A vertical move does nothing
  await swipe({ browser }, [195, 200], [195, 420])
  await expect(viewer).toContainText('2 of 2')
  // To the right: the previous one; to the left: the next one
  await swipe({ browser }, [100, 300], [300, 300])
  await expect(viewer).toContainText('1 of 2')
  await swipe({ browser }, [300, 300], [100, 300])
  await expect(viewer).toContainText('2 of 2')
  // The arrows and the keys still work
  await viewer.getByLabel('Previous image').click()
  await expect(viewer).toContainText('1 of 2')
  await browser.keyboard.press('ArrowRight')
  await expect(viewer).toContainText('2 of 2')

  // Clear of the notch and the home bar
  expect(
    await asksForSafeArea({ browser }, '[data-testid="image-viewer"]', 'top')
  ).toBe(true)
})
