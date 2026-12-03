// The text of the composer is 15 px, as the message it sends (Clément,
// 2026-10-28); on a touch screen it is 16 px, as iOS zooms the page into a
// field under 16 px and does not zoom back out (Emil skills audit,
// mobile-native §4, D635). Enter keeps sending there (Clément, 2026-12-03);
// the key of the touch keyboard says « send » (`enterkeyhint`). Its own file: the item may be dropped alone.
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

test('on a touch screen the key of the keyboard says « send », and Enter still sends', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Touch send ${String(Date.now())}`
  await createRoom(name, 'Type here')
  await emulateTouchScreen(fixtures)
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })

  expect(
    await browser.evaluate(
      () =>
        document
          .querySelector('[data-testid="composer-input"]')
          ?.getAttribute('enterkeyhint') ?? ''
    )
  ).toBe('send')
  const text = `Sent by Enter ${String(Date.now())}`
  await screen.getByTestId('composer-input').fill(text)
  await browser.keyboard.press('Enter')
  await expect(screen.getByText(text)).toBeVisible({ timeout: 30_000 })
})

test('on a touch screen a tap leaves no grey flash and no wait for a double tap on the controls', async fixtures => {
  const { screen } = fixtures
  const name = `Touch tap ${String(Date.now())}`
  await createRoom(name, 'Type here')
  await emulateTouchScreen(fixtures)
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await expect(screen.getByTestId('composer-send')).toBeVisible({
    timeout: 30_000
  })

  expect(
    await cssOf(fixtures, '[data-testid="composer-send"]', 'touch-action')
  ).toBe('manipulation')
  expect(
    await cssOf(
      fixtures,
      '[data-testid="composer-send"]',
      '-webkit-tap-highlight-color'
    )
  ).toMatch(/^(transparent|rgba\(0, 0, 0, 0\))$/)
})
