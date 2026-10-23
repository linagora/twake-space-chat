// A PDF of a message opens in the viewer, shown by the browser, with its
// download and its close; never downloaded on a click alone.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const PDF = new URL('../fixtures/report.pdf', import.meta.url).pathname

test('a user reads a PDF sent in a room without downloading it', async fixtures => {
  const { screen } = fixtures
  const name = `Pdf viewer ${String(Date.now())}`
  await createRoom(name, 'The report')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  await screen.getByTestId('composer-file').setInputFiles(PDF)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()

  const file = screen
    .getByTestId('message')
    .getByRole('button', { name: /report\.pdf/ })
  await expect(file).toBeVisible({ timeout: 30_000 })
  await file.click()

  const viewer = screen.getByTestId('image-viewer')
  await expect(
    viewer.getByRole('heading', { name: 'report.pdf' })
  ).toBeVisible()
  await expect(viewer.getByTestId('pdf-viewer-frame')).toBeVisible()
  await expect(viewer.getByTestId('image-viewer-download')).toBeVisible()
  await viewer.getByRole('button', { name: 'Close' }).click()
  await expect(viewer).toHaveCount(0)
})
