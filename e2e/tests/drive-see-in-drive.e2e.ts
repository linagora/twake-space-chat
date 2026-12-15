import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'
import { INTENT, routeTwakeServices } from './twakeServices'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// Drive as the three intents of « See in Drive » see it (twake-drive
// docs/upload-intent.md, lookup-intent.md, open-intent.md): UPLOAD (data with
// `files`) stores the file, LOOKUP (data with `references`) finds the file
// again for the references the upload took, OPEN (data with `id`) shows the
// viewer and stays open until the user closes it.
const FILE_ID = 'f-saved'
const DRIVE_SERVICE = `<!doctype html><html lang="en"><title>Drive</title><body><script>
const saved = []
window.addEventListener('message', event => {
  const data = event.data || {}
  if (data.files) {
    data.files.forEach((file, index) => saved.push((data.references || [])[index]))
    parent.postMessage({ type: '${INTENT}:done', document: data.files.map(file => ({
      id: '${FILE_ID}', name: file.name
    })) }, '*')
  } else if (data.references) {
    const files = {}
    data.references.forEach(ref => {
      files[ref.id] = saved.some(s => s && s.id === ref.id) ? { fileId: '${FILE_ID}' } : null
    })
    parent.postMessage({ type: '${INTENT}:done', document: { files } }, '*')
  } else if (data.id) {
    document.body.textContent = 'Viewer of ' + data.id
    parent.postMessage({ type: '${INTENT}:readyToUse' }, '*')
  }
})
parent.postMessage({ type: '${INTENT}:ready' }, '*')
</script></body></html>`

test('a user saves a picture to Twake Drive, then sees it in Drive from the menu, also after a reload', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser, DRIVE_SERVICE)
  const name = `See in Drive ${String(Date.now())}`
  await createRoom(name, 'a picture follows')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen
    .getByTestId('composer-file')
    .setInputFiles(new URL('../fixtures/photo.png', import.meta.url).pathname)
  await screen.getByTestId('composer-send').click()
  await expect(screen.getByTestId('image-preview')).toBeVisible({
    timeout: 30_000
  })

  const openDownload = async (): Promise<void> => {
    const photo = screen.getByTestId('message').last()
    await photo.getByTestId('message-hover').hover()
    await photo.getByTestId('message-more').click()
    await screen.getByTestId('message-download').hover()
  }

  // Not saved yet: « To Twake Drive », and no « See in Drive »
  await openDownload()
  await expect(screen.getByTestId('message-see-in-drive')).toHaveCount(0)
  await screen.getByTestId('message-download-drive').click()
  await expect(screen.getByRole('alert')).toContainText(
    'Saved to Twake Drive',
    {
      timeout: 30_000
    }
  )

  // At once « See in Drive » takes its place, and opens the viewer of Drive
  await openDownload()
  await expect(screen.getByTestId('message-download-drive')).toHaveCount(0)
  await screen.getByTestId('message-see-in-drive').click()
  await expect(screen.getByRole('dialog')).toBeVisible()
  await expect(
    browser.frameLocator('iframe').first().locator('body')
  ).toContainText(`Viewer of ${FILE_ID}`, { timeout: 30_000 })
  await browser.keyboard.press('Escape')
  await expect(screen.getByRole('dialog')).toHaveCount(0)

  // A new opening of the room: the mark of the room account data makes Chat
  // ask Drive, which finds the file again
  await browser.reload()
  await openRoom({ screen }, name)
  await openDownload()
  await expect(screen.getByTestId('message-see-in-drive')).toBeVisible({
    timeout: 30_000
  })
})
