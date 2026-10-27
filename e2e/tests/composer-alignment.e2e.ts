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

  const field = await screen.getByTestId('composer-field').boundingBox()
  const mic = await screen.getByTestId('composer-voice').boundingBox()
  expect(Math.abs(field!.y - mic!.y)).toBeLessThanOrEqual(1)
  expect(Math.abs(field!.height - mic!.height)).toBeLessThanOrEqual(1)
  await screen.getByTestId('composer-input').fill('dwdw')
  const send = await screen.getByTestId('composer-send').boundingBox()
  expect(Math.abs(field!.y - send!.y)).toBeLessThanOrEqual(1)
})
