// A .tiff goes as an image but the browser cannot draw it: its tile says so
// and offers the download, instead of staying blank (#1164).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const TIFF = new URL('../fixtures/photo.tiff', import.meta.url).pathname

test('a .tiff shows that it cannot be displayed and says to download it', async ({
  app,
  browser,
  screen
}) => {
  const name = `Tiff ${String(Date.now())}`
  await createRoom(name, 'A scan')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('composer-file').setInputFiles(TIFF)
  await screen.getByTestId('composer-send').click()

  await expect(
    screen.getByText(
      "This image couldn't be displayed here. Download it to view."
    )
  ).toBeVisible({ timeout: 30_000 })
})
