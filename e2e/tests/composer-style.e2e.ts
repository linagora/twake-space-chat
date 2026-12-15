// The composer of the account (need of Clément, 2026-11-13): Settings ›
// Appearance chooses between the new composer (one row of small tools under
// the text, the default) and the classic one (the bar of formats over the
// text with the Scribe on its left, the lists in it, a round Send beside the
// field). The choice is kept in the account data and the composer follows it.
// Written, not run here: the e2e run nightly (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { unfoldFormats } from './composerTools'
import { openRoom, signIn } from './flows'
import { bobReadsLastContent, createRoom, login } from './rooms'
import { routeTwakeServices } from './twakeServices'

const HOMESERVER = 'http://127.0.0.1:8008'
const COMPOSER_STYLE = 'app.twake.chat.composer_style'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

/** Alice's choice, as the server keeps it: her account data. */
async function aliceComposerStyle(content?: object): Promise<unknown> {
  const token = await login('alice')
  const url = `${HOMESERVER}/_matrix/client/v3/user/${encodeURIComponent('@alice:localhost')}/account_data/${COMPOSER_STYLE}`
  if (content) {
    await fetch(url, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify(content)
    })
    return content
  }
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${token}` }
  })
  return response.ok ? await response.json() : null
}

test('a user chooses the classic composer in Settings, and the room shows it, then goes back to the new one', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser)
  // Another run may have left it on classic: start from the default
  await aliceComposerStyle({ style: 'new' })
  const name = `Composer style ${String(Date.now())}`
  const roomId = await createRoom(name, 'Which composer?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  // The new one: « Aa » in the row, no bar over the text, no Send while empty
  await expect(screen.getByTestId('composer-formatting-toggle')).toBeVisible()
  await expect(screen.getByTestId('composer-formatting')).toBeHidden()
  await expect(screen.getByTestId('composer-send')).toHaveCount(0)

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  // The two choices, the new one chosen
  await expect(screen.getByTestId('composer-style-new')).toBeChecked()
  await expect(screen.getByTestId('composer-style-classic')).not.toBeChecked()
  await expectNoAxeViolations(browser)

  await screen.getByTestId('composer-style-classic').click()
  await expect(screen.getByTestId('composer-style-classic')).toBeChecked()
  await expect.poll(() => aliceComposerStyle()).toEqual({ style: 'classic' })

  await screen.getByTestId('nav-chat').click()
  await openRoom({ screen }, name)

  // The classic one: the bar of formats over the text from the start, the
  // Scribe on its left, the lists in it, no « Aa »
  await expect(screen.getByTestId('composer-formatting')).toBeVisible()
  await expect(screen.getByTestId('composer-formatting-toggle')).toHaveCount(0)
  for (const format of [
    'bold',
    'italic',
    'underline',
    'strike',
    'link',
    'bullet_list',
    'ordered_list',
    'quote',
    'code',
    'code_block'
  ])
    await expect(screen.getByTestId(`format-${format}`)).toBeVisible()
  const input = screen.getByTestId('composer-input')
  const bar = (await screen.getByTestId('composer-formatting').boundingBox())!
  const text = (await input.boundingBox())!
  expect(bar.y + bar.height).toBeLessThanOrEqual(text.y + 1)
  const scribe = await screen.getByTestId('scribe-toggle').boundingBox()
  const bold = (await screen.getByTestId('format-bold').boundingBox())!
  if (scribe) expect(scribe.x).toBeLessThan(bold.x)

  // The round button is outside the field, at its right: the microphone,
  // then Send once there is text
  const field = (await screen.getByTestId('composer-field').boundingBox())!
  const voice = (await screen.getByTestId('composer-voice').boundingBox())!
  expect(voice.x).toBeGreaterThanOrEqual(field.x + field.width - 1)
  await input.fill('hello classic')
  await expect(screen.getByTestId('composer-voice')).toHaveCount(0)
  const send = (await screen.getByTestId('composer-send').boundingBox())!
  expect(send.x).toBeGreaterThanOrEqual(field.x + field.width - 1)
  expect(send.height).toBeGreaterThanOrEqual(36)

  // A list from the bar, sent
  await input.press('ControlOrMeta+a')
  await screen.getByTestId('format-bullet_list').click()
  await expect(input).toHaveText('- hello classic')
  await screen.getByTestId('composer-send').click()
  await expect
    .poll(async () => (await bobReadsLastContent(roomId)).body)
    .toBe('- hello classic')

  // The choice survives a reload: it is in the account
  await browser.reload()
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('composer-formatting')).toBeVisible()

  // Back to the new one
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await expect(screen.getByTestId('composer-style-classic')).toBeChecked()
  await screen.getByTestId('composer-style-new').click()
  await expect.poll(() => aliceComposerStyle()).toEqual({ style: 'new' })
  await screen.getByTestId('nav-chat').click()
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('composer-formatting')).toBeHidden()
  await unfoldFormats(screen)
  await expect(screen.getByTestId('format-bullet_list')).toHaveCount(0)
})

test('a user who chose the classic composer on another device finds it in the room', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser)
  await aliceComposerStyle({ style: 'new' })
  const name = `Composer other ${String(Date.now())}`
  await createRoom(name, 'Already classic')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('composer-formatting-toggle')).toBeVisible()

  // Another device chooses classic: the open room follows, with no reload
  await aliceComposerStyle({ style: 'classic' })
  await expect(screen.getByTestId('composer-formatting')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('composer-formatting-toggle')).toHaveCount(0)

  // Back to the default for the tests that follow
  await aliceComposerStyle({ style: 'new' })
})

test('the classic composer keeps the Scribe: its options take the place of the formats', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser)
  await aliceComposerStyle({ style: 'classic' })
  const name = `Composer classic scribe ${String(Date.now())}`
  await createRoom(name, 'Who comes tomorrow?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('composer-input').fill('helo every one')
  await screen.getByTestId('scribe-toggle').click()
  await expect(screen.getByTestId('scribe-correct-grammar')).toBeVisible()
  await expect(screen.getByTestId('composer-formatting')).toBeHidden()
  await screen.getByTestId('scribe-correct-grammar').click()
  await expect(screen.getByTestId('composer-input')).not.toHaveText(
    'helo every one'
  )

  await screen.getByTestId('scribe-toggle').click()
  await expect(screen.getByTestId('composer-formatting')).toBeVisible()

  await aliceComposerStyle({ style: 'new' })
})
