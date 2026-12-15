// Feedback of 2026-11-25 (Clément).
// - The Settings menu has no « Profile » row any more: the block of the user
//   at its top (avatar, name, id, chevron) opens Profile, and shows it as the
//   page on screen.
// - On a touch screen the tiles of an album no longer show their menu all at
//   once: as for a message (D634), a long press on the image of a tile opens
//   the menu of its « … ». The runner has no touch: `touch.ts` makes its
//   Chromium answer every media query as a phone does, and sends the events
//   of a long press.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn, type Fixtures } from './flows'
import { createRoom } from './rooms'
import { emulateTouchScreen, longPress, restOn } from './touch'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const PHOTO = new URL('../fixtures/photo.png', import.meta.url).pathname
const TILE = '[data-testid="image-album"] [data-testid="album-tile"]'

test('the Settings list has no Profile row: the block of the user opens Profile', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()

  const block = screen.getByTestId('settings-profile')
  await expect(block).toBeVisible({ timeout: 30_000 })
  // The other sections are listed, Profile is not among them
  await expect(screen.getByTestId('open-notifications')).toBeVisible()
  await expect(screen.getByTestId('open-account')).toHaveCount(0)

  await screen.getByTestId('open-notifications').click()
  await expect(block).not.toHaveAttribute('aria-current', 'page')

  await block.click()
  await expect(
    screen.getByRole('heading', { level: 1, name: 'Profile' })
  ).toBeVisible({ timeout: 30_000 })
  await expect(block).toHaveAttribute('aria-current', 'page')
})

/** How opaque the « … » of each tile is drawn, its boxes up to the tile
 * included: 0 when hidden. */
function moreOpacities({
  browser
}: Pick<Fixtures, 'browser'>): Promise<number[]> {
  return browser.evaluate(
    tiles =>
      Array.from(document.querySelectorAll(tiles)).map(tile => {
        let opacity = 1
        let box = tile.querySelector('[data-testid="message-more"]')
        while (box && box !== tile.parentElement) {
          opacity *= Number(getComputedStyle(box).opacity)
          box = box.parentElement
        }
        return opacity
      }),
    TILE
  )
}

test('on a touch phone an album shows no tile menu until a long press on a tile', async ({
  app,
  browser,
  screen
}) => {
  const name = `Album touch ${String(Date.now())}`
  await createRoom(name, 'Two pictures')
  await browser.setViewport({ width: 390, height: 844 })
  await emulateTouchScreen({ browser })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('composer-file').setInputFiles([PHOTO, PHOTO])
  await screen.getByTestId('composer-send').click()
  const tiles = screen.getByTestId('image-album').getByTestId('album-tile')
  await expect(tiles).toHaveCount(2, { timeout: 30_000 })
  await expect(tiles.nth(1)).toBeVisible()

  // At rest, and with the finger just lifted from the first tile (the hover
  // a tap leaves on a phone), no tile shows its menu
  expect(await moreOpacities({ browser })).toEqual([0, 0])
  await restOn(
    { app, browser, screen },
    `${TILE} [data-testid="image-preview"]`
  )
  expect(await moreOpacities({ browser })).toEqual([0, 0])

  // A finger held on the image of the first tile: one menu, where it is
  const image = await tiles.nth(0).getByTestId('image-preview').boundingBox()
  if (!image) throw new Error('the first image is not on screen')
  const finger = {
    x: Math.round(image.x + image.width / 2),
    y: Math.round(image.y + image.height / 2)
  }
  await longPress({ browser }, `${TILE} [data-testid="image-preview"]`, finger)

  const menu = screen.getByRole('menu', { name: 'Message actions' })
  await expect(menu).toBeVisible()
  expect(
    await browser.evaluate(
      () => document.querySelectorAll('[role="menu"]').length
    )
  ).toBe(1)
  const paper = await browser.evaluate(() => {
    const rect = document
      .querySelector('[role="menu"]')
      ?.closest('.MuiPopover-paper')
      ?.getBoundingClientRect()
    return rect
      ? {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom
        }
      : null
  })
  if (!paper) throw new Error('no menu paper')
  const dx = Math.max(paper.left - finger.x, 0, finger.x - paper.right)
  const dy = Math.max(paper.top - finger.y, 0, finger.y - paper.bottom)
  expect(Math.hypot(dx, dy)).toBeLessThanOrEqual(16)
  // The click that ended the press opened no viewer over the menu
  await expect(screen.getByTestId('image-viewer')).toHaveCount(0)
  // The album the menu is about shows it while the menu is open (D927)
  const album = screen.getByTestId('image-album')
  await expect(album).toHaveAttribute('data-menu-open', 'true')

  await browser.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(album).not.toHaveAttribute('data-menu-open', 'true')
})
