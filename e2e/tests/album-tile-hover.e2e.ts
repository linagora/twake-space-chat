// The hover of a tile of an album (Bob, 2026-11-09): its quick reactions ran
// out of the bubble and off the timeline from the left tile, and its Reply /
// « … » pill was drawn as an ellipse. The row stays within the album: from a
// tile of the left column it lines up with the left edge of the tile, from
// one of the right column with its right edge. The pill has round ends.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the quick reactions of an album tile stay within the album, its pill has round ends', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Album hover ${String(Date.now())}`
  await createRoom(name, 'Two pictures')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  const photo = new URL('../fixtures/photo.png', import.meta.url).pathname
  await screen.getByTestId('composer-file').setInputFiles([photo, photo])
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()
  const album = screen.getByTestId('image-album')
  const tiles = album.getByTestId('album-tile')
  await expect(tiles).toHaveCount(2, { timeout: 30_000 })

  // The album: from the left edge of its left tile to the right edge of its
  // right one
  const left = (await tiles.nth(0).boundingBox())!
  const right = (await tiles.nth(1).boundingBox())!
  const albumStart = left.x
  const albumEnd = right.x + right.width
  // The row stands a few pixels in from the edge it lines up with
  const inset = 12

  for (const [index, tile, side] of [
    [0, left, 'left'],
    [1, right, 'right']
  ] as const) {
    await tiles.nth(index).hover()
    const row = tiles.nth(index).getByTestId('message-hover-reactions')
    await expect(row).toBeVisible()
    const box = (await row.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(albumStart - 1)
    expect(box.x + box.width).toBeLessThanOrEqual(albumEnd + 1)
    if (side === 'left') {
      expect(Math.abs(box.x - tile.x)).toBeLessThanOrEqual(inset)
    } else {
      expect(
        Math.abs(box.x + box.width - (tile.x + tile.width))
      ).toBeLessThanOrEqual(inset)
    }
  }

  // The pill of Reply and « … »: the box drawn behind the two buttons, its
  // corners round to half its height (a percentage would draw an ellipse)
  await tiles.nth(0).hover()
  const pill = await browser.evaluate(() => {
    const tile = document.querySelector('[data-testid="album-tile"]')
    let box = tile?.querySelector('[data-testid="message-more"]')?.parentElement
    while (
      box &&
      box !== tile &&
      getComputedStyle(box).backgroundColor === 'rgba(0, 0, 0, 0)'
    ) {
      box = box.parentElement
    }
    if (!box || box === tile) return null
    const rect = box.getBoundingClientRect()
    return {
      radius: getComputedStyle(box).borderTopLeftRadius,
      width: rect.width,
      height: rect.height
    }
  })
  expect(pill).not.toBeNull()
  expect(pill!.width).toBeGreaterThan(pill!.height)
  expect(pill!.radius).toMatch(/px$/)
  expect(parseFloat(pill!.radius)).toBeGreaterThanOrEqual(pill!.height / 2 - 1)
})
