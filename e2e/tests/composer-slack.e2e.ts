import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'
import { routeTwakeServices } from './twakeServices'

const NOTES = new URL('../fixtures/notes.txt', import.meta.url).pathname

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('« Aa » and Scribe unfold in the row under the text, one at a time, the composer keeping its height', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser)
  const name = `Composer slack ${String(Date.now())}`
  await createRoom(name, 'Who comes tomorrow?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const height = async (): Promise<number> =>
    (await screen.getByTestId('composer-field').boundingBox())!.height
  const folded = await height()
  await expect(screen.getByTestId('composer-formatting')).toBeHidden()
  await expect(screen.getByTestId('scribe')).toBeHidden()

  const aa = screen.getByTestId('composer-formatting-toggle')
  await aa.click()
  await expect(screen.getByTestId('composer-formatting')).toBeVisible()
  await expect(screen.getByTestId('format-bold')).toBeVisible()
  await expect(screen.getByTestId('format-bullet_list')).toHaveCount(0)
  await expect(screen.getByTestId('format-ordered_list')).toHaveCount(0)
  expect(await height()).toBe(folded)
  const formats = (await screen.getByTestId('format-bold').boundingBox())!
  const aaBox = (await aa.boundingBox())!
  const emoji = (await screen.getByTestId('composer-emoji').boundingBox())!
  for (const box of [aaBox, emoji, formats]) {
    expect(box.width).toBe(32)
    expect(box.height).toBe(32)
  }
  expect(formats.x).toBeGreaterThan(aaBox.x)
  expect(formats.x).toBeLessThan(emoji.x)
  expect(Math.abs(formats.y - aaBox.y)).toBeLessThanOrEqual(8)

  await screen.getByTestId('composer-input').fill('helo')
  await screen.getByTestId('scribe-toggle').click()
  await expect(screen.getByTestId('scribe')).toBeVisible()
  await expect(screen.getByTestId('scribe-correct-grammar')).toBeVisible()
  await expect(screen.getByTestId('composer-formatting')).toBeHidden()
  expect(await height()).toBe(folded)
  await aa.click()
  await expect(screen.getByTestId('scribe')).toBeHidden()
  await expect(
    screen.getByTestId('composer-formatting').getByTestId('scribe-toggle')
  ).toHaveCount(0)

  await aa.click()
  await expect(screen.getByTestId('composer-formatting')).toBeHidden()
  expect(await height()).toBe(folded)

  await aa.click()
  await expect(screen.getByTestId('composer-formatting')).toBeVisible()
  await aa.click()
  expect(await height()).toBe(folded)
  await expect(screen.getByTestId('composer-formatting')).toBeHidden()
  expect(await height()).toBe(folded)
})

test('a file waiting shows Send at once, with no text, and the microphone goes', async ({
  app,
  browser,
  screen
}) => {
  const name = `Composer file ${String(Date.now())}`
  await createRoom(name, 'A file to send')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await expect(screen.getByTestId('composer-send')).toHaveCount(0)
  await expect(screen.getByTestId('composer-voice')).toBeVisible()
  await screen.getByTestId('composer-file').setInputFiles(NOTES)
  await expect(screen.getByTestId('composer-attachment')).toBeVisible()
  await expect(screen.getByTestId('composer-send')).toBeVisible()
  await expect(screen.getByTestId('composer-voice')).toHaveCount(0)
})

test('on a phone the row of tools scrolls sideways instead of growing', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser)
  const name = `Composer phone ${String(Date.now())}`
  await createRoom(name, 'Who comes tomorrow?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await browser.setViewport({ width: 320, height: 700 })

  await expect(screen.getByTestId('composer-attach')).toBeVisible()
  const row = await browser.evaluate(() => {
    let node: HTMLElement | null = document.querySelector(
      '[data-testid="composer-attach"]'
    )
    const emoji = document.querySelector('[data-testid="composer-emoji"]')
    while (node && !node.contains(emoji)) node = node.parentElement
    return node ? getComputedStyle(node).overflowX : 'none'
  })
  expect(['auto', 'scroll']).toContain(row)
  expect(
    await browser.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
})

test('on a phone Send stays in view, glued to the right, with text and Scribe unfolded', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser)
  const name = `Composer send ${String(Date.now())}`
  await createRoom(name, 'Who comes tomorrow?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await browser.setViewport({ width: 320, height: 700 })

  await screen.getByTestId('composer-input').fill('helo')
  await screen.getByTestId('scribe-toggle').click()
  await expect(screen.getByTestId('scribe')).toBeVisible()

  const send = (await screen.getByTestId('composer-send').boundingBox())!
  expect(send.x).toBeGreaterThanOrEqual(0)
  expect(send.x + send.width).toBeLessThanOrEqual(320)
  expect(
    await browser.evaluate(() => {
      for (
        let node = document.querySelector(
          '[data-testid="composer-send"]'
        )?.parentElement;
        node;
        node = node.parentElement
      )
        if (['auto', 'scroll'].includes(getComputedStyle(node).overflowX))
          return true
      return false
    })
  ).toBe(false)
})
