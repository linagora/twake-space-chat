// The composer of the account (need of Clément, 2026-12-16): Settings ›
// Appearance chooses between Modern (one row of small tools under the text,
// the default) and Compact (one row: « + », the field holding the Scribe,
// « Aa » and the smiley, then the round microphone or Send; replaces
// Classic). The choice is kept in the account data and the composer follows it.
// Written, not run here: the e2e run nightly (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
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

test('a user chooses the compact composer in Settings, types and sends from its one row, then goes back to Modern', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser)
  // Another run may have left it on compact: start from the default
  await aliceComposerStyle({ style: 'new' })
  const name = `Composer style ${String(Date.now())}`
  const roomId = await createRoom(name, 'Which composer?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  // Modern: « + » in the field, no Send while empty
  await expect(screen.getByTestId('composer-formatting-toggle')).toBeVisible()
  await expect(screen.getByTestId('composer-send')).toHaveCount(0)

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  // Two choices, Modern chosen, no Classic
  await expect(screen.getByTestId('composer-style-new')).toBeChecked()
  await expect(screen.getByTestId('composer-style-compact')).not.toBeChecked()
  await expect(screen.getByTestId('composer-style-classic')).toHaveCount(0)
  await expectNoAxeViolations(browser)

  await screen.getByTestId('composer-style-compact').click()
  await expect(screen.getByTestId('composer-style-compact')).toBeChecked()
  await expect.poll(() => aliceComposerStyle()).toEqual({ style: 'compact' })

  await screen.getByTestId('nav-chat').click()
  await openRoom({ screen }, name)

  // Compact: one row, « + » outside the field, Scribe, « Aa » and the smiley
  // inside it at its right, the microphone outside after it
  const input = screen.getByTestId('composer-input')
  const field = (await screen.getByTestId('composer-field').boundingBox())!
  const plus = (await screen.getByTestId('composer-attach').boundingBox())!
  expect(plus.x + plus.width).toBeLessThanOrEqual(field.x + 1)
  expect(plus.width).toBe(46)
  expect(plus.height).toBe(field.height)
  for (const tool of [
    'scribe-toggle',
    'composer-formatting-toggle',
    'composer-emoji'
  ]) {
    const box = (await screen.getByTestId(tool).boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(field.x)
    expect(box.x + box.width).toBeLessThanOrEqual(field.x + field.width + 1)
  }
  const voice = (await screen.getByTestId('composer-voice').boundingBox())!
  expect(voice.x).toBeGreaterThanOrEqual(field.x + field.width - 1)
  expect(voice.width).toBe(46)
  expect(voice.height).toBe(field.height)
  await expect(screen.getByTestId('composer-formatting')).toBeHidden()

  // One row: the round button is centred on the pill, not sunk below it
  const centreY = (box: { y: number; height: number }): number =>
    box.y + box.height / 2
  expect(
    Math.abs(centreY(voice) - centreY(field)),
    'the microphone is centred on the one-row field'
  ).toBeLessThanOrEqual(0.5)

  // « Aa » opens the formats over the field, the icons of the row stay
  const aaBefore = (await screen
    .getByTestId('composer-formatting-toggle')
    .boundingBox())!
  await screen.getByTestId('composer-formatting-toggle').click()
  await expect(screen.getByTestId('composer-formatting')).toBeVisible()
  const bar = (await screen.getByTestId('composer-formatting').boundingBox())!
  expect(bar.y + bar.height).toBeLessThanOrEqual(field.y + 1)
  const aaAfter = (await screen
    .getByTestId('composer-formatting-toggle')
    .boundingBox())!
  expect(Math.abs(aaAfter.x - aaBefore.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(aaAfter.y - aaBefore.y)).toBeLessThanOrEqual(1)
  await input.press('Escape')
  await expect(screen.getByTestId('composer-formatting')).toBeHidden()

  // Several rows: the field grows upwards and the button stays at its bottom
  await input.fill('one')
  await input.press('Shift+Enter')
  await input.pressSequentially('two')
  await input.press('Shift+Enter')
  await input.pressSequentially('three')
  const tall = (await screen.getByTestId('composer-field').boundingBox())!
  const sendTall = (await screen.getByTestId('composer-send').boundingBox())!
  expect(tall.height).toBeGreaterThan(field.height + 20)
  expect(
    Math.abs(sendTall.y + sendTall.height - (tall.y + tall.height))
  ).toBeLessThanOrEqual(1)
  await input.fill('')
  await expect(screen.getByTestId('composer-voice')).toBeVisible()

  // Type, Send takes the place of the microphone, send
  await input.fill('hello compact')
  await expect(screen.getByTestId('composer-voice')).toHaveCount(0)
  await expect(screen.getByTestId('composer-send')).toBeVisible()
  const send = (await screen.getByTestId('composer-send').boundingBox())!
  expect(send.width).toBe(46)
  expect(send.height).toBe(46)
  await expectNoAxeViolations(browser)
  await screen.getByTestId('composer-send').click()
  await expect
    .poll(async () => (await bobReadsLastContent(roomId)).body)
    .toBe('hello compact')

  // The choice survives a reload: it is in the account
  await browser.reload()
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('composer-voice')).toBeVisible()
  const reloaded = (await screen.getByTestId('composer-field').boundingBox())!
  const reloadedPlus = (await screen
    .getByTestId('composer-attach')
    .boundingBox())!
  expect(reloadedPlus.x + reloadedPlus.width).toBeLessThanOrEqual(
    reloaded.x + 1
  )

  // Back to Modern
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await expect(screen.getByTestId('composer-style-compact')).toBeChecked()
  await screen.getByTestId('composer-style-new').click()
  await expect.poll(() => aliceComposerStyle()).toEqual({ style: 'new' })
})

test('a user who chose Compact on another device finds it in the room', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser)
  await aliceComposerStyle({ style: 'new' })
  const name = `Composer other ${String(Date.now())}`
  await createRoom(name, 'Already compact')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const inField = async (): Promise<boolean> => {
    const field = (await screen.getByTestId('composer-field').boundingBox())!
    const plus = (await screen.getByTestId('composer-attach').boundingBox())!
    return plus.x >= field.x
  }
  expect(await inField()).toBe(true)

  // Another device chooses Compact: the open room follows, with no reload
  await aliceComposerStyle({ style: 'compact' })
  await expect.poll(inField, { timeout: 30_000 }).toBe(false)

  // Back to the default for the tests that follow
  await aliceComposerStyle({ style: 'new' })
})

test('a Classic kept in the account by an older version reads as Modern', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser)
  await aliceComposerStyle({ style: 'classic' })
  const name = `Composer was classic ${String(Date.now())}`
  await createRoom(name, 'Once classic')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await expect(screen.getByTestId('composer-formatting-toggle')).toBeVisible()
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await expect(screen.getByTestId('composer-style-new')).toBeChecked()

  await aliceComposerStyle({ style: 'new' })
})

test('the compact composer keeps the Scribe: its options open over the field, and an empty field asks to write first', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser)
  await aliceComposerStyle({ style: 'compact' })
  const name = `Composer compact scribe ${String(Date.now())}`
  await createRoom(name, 'Who comes tomorrow?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('scribe-toggle').click()
  await expect(screen.getByText('Write a message first')).toBeVisible()

  await screen.getByTestId('composer-input').fill('helo every one')
  await screen.getByTestId('scribe-toggle').click()
  await expect(screen.getByTestId('scribe-correct-grammar')).toBeVisible()
  await screen.getByTestId('scribe-correct-grammar').click()
  await expect(screen.getByTestId('composer-input')).not.toHaveText(
    'helo every one'
  )

  await screen.getByTestId('composer-input').press('Escape')
  await expect(screen.getByTestId('scribe-correct-grammar')).toHaveCount(0)

  await aliceComposerStyle({ style: 'new' })
})
