// The text of the composer is 15 px, as the message it sends (Clément,
// 2026-10-28); on a touch screen it is 16 px, as iOS zooms the page into a
// field under 16 px and does not zoom back out (Emil skills audit,
// mobile-native §4, D635). Its own file: the item may be dropped alone.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { cssOf, openRoom, signIn } from './flows'
import { createRoom } from './rooms'
import { emulateTouchScreen } from './touch'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const fontSizeOfComposer = async (
  fixtures: Parameters<typeof cssOf>[0]
): Promise<number> =>
  parseFloat(
    await cssOf(fixtures, '[data-testid="composer-input"]', 'font-size')
  )

test('on a touch screen the text of the composer is 16 px: iOS does not zoom into it', async fixtures => {
  const { screen } = fixtures
  const name = `Touch composer ${String(Date.now())}`
  await createRoom(name, 'Type here')
  await emulateTouchScreen(fixtures)
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('composer-input').fill('Hello')

  expect(await fontSizeOfComposer(fixtures)).toBeGreaterThanOrEqual(16)
})

test('with a mouse the text of the composer stays 15 px, as the message it sends', async fixtures => {
  const { screen } = fixtures
  const name = `Mouse composer ${String(Date.now())}`
  await createRoom(name, 'Type here')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })

  expect(await fontSizeOfComposer(fixtures)).toBe(15)
})
