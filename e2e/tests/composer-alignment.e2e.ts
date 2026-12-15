import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// The text is on top, the row of tools under it: « + » and Send share a line
test('the row of tools sits under the text, « + » and Send on the same line', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Composer line ${stamp}`, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Composer line ${stamp}`)

  const input = screen.getByTestId('composer-input')
  await input.fill('dwdw')
  const field = await input.boundingBox()
  const attach = await screen.getByTestId('composer-attach').boundingBox()
  const send = await screen.getByTestId('composer-send').boundingBox()
  const middle = (box: { y: number; height: number }) => box.y + box.height / 2
  expect(attach!.y).toBeGreaterThanOrEqual(field!.y + field!.height - 1)
  expect(Math.abs(middle(attach!) - middle(send!))).toBeLessThanOrEqual(1)
  // Send is at the right end of the row
  expect(send!.x).toBeGreaterThan(attach!.x)
})

// No round 48 px button any more: the microphone and Send are small, and
// there is no Send while there is nothing to send
test('the microphone and Send are small, and the one replaces the other', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Composer edge ${stamp}`, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Composer edge ${stamp}`)

  await expect(screen.getByTestId('composer-send')).toHaveCount(0)
  const mic = await screen.getByTestId('composer-voice').boundingBox()
  expect(mic!.height).toBeLessThanOrEqual(32)
  await screen.getByTestId('composer-input').fill('dwdw')
  await expect(screen.getByTestId('composer-voice')).toHaveCount(0)
  const send = await screen.getByTestId('composer-send').boundingBox()
  expect(send!.height).toBeLessThanOrEqual(32)
})

// What is typed looks as it will be sent: the font of a bubble (Clément, 2026-10-28)
test('the composer types in the font of the bubbles', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Composer font ${stamp}`, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Composer font ${stamp}`)

  const font = (element: Element) => {
    const style = getComputedStyle(element)
    return `${style.fontSize} ${style.fontWeight} ${style.lineHeight}`
  }
  await expect(screen.getByText('Hello')).toBeVisible({ timeout: 30_000 })
  const bubble = await screen.getByText('Hello').evaluate(font)
  const typed = await screen.getByTestId('composer-input').evaluate(font)
  expect(typed).toBe(bubble)
})
