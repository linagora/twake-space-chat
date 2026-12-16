// Two details of the room (design feedback room, Bob, 2026-12-15): the pinned
// pill of the header is as tall as the group of actions beside it, and a PDF
// sent in a message shows the PDF icon of Twake UI. Written for the nightly
// run (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { alicePins, bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const PDF = new URL('../fixtures/report.pdf', import.meta.url).pathname

test('the pinned pill is as tall as the group of actions, and a PDF sent shows the PDF icon', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Pill and icon ${stamp}`
  const roomId = await createRoom(name, `hello ${stamp}`)
  const pinned = await bobSays(roomId, `the agenda ${stamp}`)
  await alicePins(roomId, [pinned])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const header = screen.getByTestId('pane-header')
  const pill = header.getByTestId('pinned-chip')
  await expect(pill).toContainText(`the agenda ${stamp}`, { timeout: 30_000 })
  const pillBox = (await pill.boundingBox())!
  const actionsBox = (await header.getByTestId('header-actions').boundingBox())!
  expect(pillBox.height).toBe(actionsBox.height)

  await screen.getByTestId('composer-file').setInputFiles(PDF)
  await screen.getByTestId('composer-send').click()
  const chip = screen.getByTestId('file-chip').last()
  await expect(chip).toBeVisible({ timeout: 30_000 })
  await expect(chip).toContainText('report.pdf')

  // The icon of the type, not a generic arrow: it has its own drawing, other
  // than the one of a file of no known type
  const drawing = await chip.locator('svg').first().innerHTML()
  await screen.getByTestId('composer-file').setInputFiles({
    name: 'thing.xyz',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('x')
  })
  await screen.getByTestId('composer-send').click()
  const unknown = screen.getByTestId('file-chip').last()
  await expect(unknown).toContainText('thing.xyz', { timeout: 30_000 })
  expect(await unknown.locator('svg').first().innerHTML()).not.toBe(drawing)
})
