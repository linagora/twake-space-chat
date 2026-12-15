// Automatic translation of received messages by the Scribe (2026-11-09): off
// by default; turned on in Settings › Appearance, a message of someone else
// in another language shows translated, as « Translate » shows it (D588).
// Written, not run here: the e2e run nightly.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom, login } from './rooms'
import { routeTwakeServices } from './twakeServices'

const HOMESERVER = 'http://127.0.0.1:8008'
const AUTO_TRANSLATE = 'app.twake.chat.auto_translate'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

/** Alice's choice, as the server keeps it: her account data. */
async function aliceAutoTranslate(content?: object): Promise<unknown> {
  const token = await login('alice')
  const url = `${HOMESERVER}/_matrix/client/v3/user/${encodeURIComponent('@alice:localhost')}/account_data/${AUTO_TRANSLATE}`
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

test('a reader turns on the automatic translation and reads a French message in English', async ({
  app,
  browser,
  screen
}) => {
  const services = await routeTwakeServices(browser)
  // Another run may have left it on: start from off
  await aliceAutoTranslate({ enabled: false, prompt: 'translate-english' })
  const french = 'Est-ce que vous venez demain pour la réunion de l’équipe ?'
  const name = `Auto translate ${String(Date.now())}`
  // Bob wrote it: a message of someone else for alice
  await createRoom(name, french)
  await signIn({ app, browser, screen })

  // Off by default: neither the language nor its help, hidden, not greyed
  // out (D646)
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  const toggle = screen.getByTestId('toggle-auto-translate')
  await expect(toggle).toBeVisible()
  // Its title names the Scribe (Clément, 2026-11-26)
  await expect(
    screen.getByRole('heading', { name: 'Automatic translation by Scribe' })
  ).toBeVisible()
  await expect(toggle).not.toBeChecked()
  await expect(screen.getByTestId('auto-translate-language')).toHaveCount(0)
  await expect(
    screen.getByText(/goes to the Scribe of your workplace/)
  ).toHaveCount(0)
  // « Play animated images automatically » right under its switch (D646)
  const top = async (testId: string): Promise<number> =>
    (await screen.getByTestId(testId).boundingBox())?.y ?? 0
  expect(await top('toggle-autoplay')).toBeGreaterThan(
    await top('toggle-auto-translate')
  )
  expect(await top('toggle-autoplay')).toBeLessThan(
    await top('density-comfortable')
  )

  // On, in the language of the screen: English, with its help
  await toggle.click()
  await expect(toggle).toBeChecked()
  await expect(screen.getByTestId('auto-translate-language')).toBeEnabled()
  await expect(
    screen.getByText(/goes to the Scribe of your workplace/)
  ).toBeVisible()
  // The language and its help between the two switches
  expect(await top('auto-translate-language')).toBeLessThan(
    await top('toggle-autoplay')
  )
  await expect
    .poll(() => aliceAutoTranslate())
    .toEqual({ enabled: true, prompt: 'translate-english' })
  await expectNoAxeViolations(browser)

  await screen.getByTestId('nav-chat').click()
  await openRoom({ screen }, name)

  // The answer of the AI of the stack, in place of the text, marked as such
  const bubble = screen.getByTestId('message').first()
  await expect(bubble).toContainText('Hello everyone.', { timeout: 30_000 })
  await expect(bubble).not.toContainText(french)
  // Its mark « Original » in the row of the time, no line under the text
  // (Clément, 2026-11-26)
  const mark = bubble.getByRole('button', {
    name: 'Translated by Scribe · Show original'
  })
  await expect(mark).toBeVisible()
  await expect(mark).toHaveText('Original')
  await expect(bubble).not.toContainText('Translated by Scribe')
  expect(services.asked).toContain('Translate the text to English')
  expect(services.asked).toContain('Est-ce que vous venez demain')

  // The original on demand, for that message
  await mark.click()
  await expect(bubble).toContainText(french)
  await expect(bubble).not.toContainText('Hello everyone.')
  await expect(
    bubble.getByRole('button', { name: 'Translated by Scribe · Show original' })
  ).toHaveCount(0)
  // For the reader alone: nothing went to the room
  await expect(screen.getByTestId('message')).toHaveCount(1)

  // Back to the default for the tests that follow
  await aliceAutoTranslate({ enabled: false, prompt: 'translate-english' })
})
