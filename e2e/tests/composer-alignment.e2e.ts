import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// One line of text, and its caret, sit on the middle of the round buttons
test('the line typed sits on the middle of the composer buttons', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Composer line ${stamp}`, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, `Composer line ${stamp}`)

  const input = screen.getByTestId('composer-input')
  await input.fill('dwdw')
  const field = await input.boundingBox()
  const attach = await screen.getByTestId('composer-attach').boundingBox()
  const middle = (box: { y: number; height: number }) => box.y + box.height / 2
  expect(Math.abs(middle(field!) - middle(attach!))).toBeLessThanOrEqual(1)
})

// The round button is as tall as one line of the field, top and bottom
test('the microphone and Send line up with the field', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Composer edge ${stamp}`, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, `Composer edge ${stamp}`)

  await screen.getByTestId('composer-input').fill('dwdw')
  const field = await screen.getByTestId('composer-field').boundingBox()
  const send = await screen.getByTestId('composer-send').boundingBox()
  expect(Math.abs(field!.y - send!.y)).toBeLessThanOrEqual(1)
  expect(Math.abs(field!.height - send!.height)).toBeLessThanOrEqual(1)
})

// What is typed looks as it will be sent: the font of a bubble (Clément, 2026-10-28)
test('the composer types in the font of the bubbles', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Composer font ${stamp}`, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, `Composer font ${stamp}`)

  const font = (element: Element) => {
    const style = getComputedStyle(element)
    return `${style.fontSize} ${style.fontWeight} ${style.lineHeight}`
  }
  await expect(screen.getByText('Hello')).toBeVisible({ timeout: 30_000 })
  const bubble = await screen.getByText('Hello').evaluate(font)
  const typed = await screen.getByTestId('composer-input').evaluate(font)
  expect(typed).toBe(bubble)
})
