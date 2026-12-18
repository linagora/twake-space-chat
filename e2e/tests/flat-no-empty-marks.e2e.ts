import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('with all bubbles on the left, a follow-up message of the same author has no empty marks line under its text', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Flat marks ${stamp}`
  await createRoom(room, `Flat marks root ${stamp}`, [
    `Flat marks next ${stamp}`
  ])
  await signIn({ app, browser, screen })
  await browser.evaluate(() => {
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ doNotDisturb: true, bubbleAlign: 'left' })
    )
    return true
  })
  await app.open('/')
  await openRoom({ screen }, room)

  const next = screen
    .getByTestId('message')
    .filter({ hasText: `Flat marks next ${stamp}` })
  await expect(next).toBeVisible({ timeout: 30_000 })
  await expect(next.getByTestId('message-header')).toHaveCount(0)

  const emptyCaptions = await next.evaluate(
    row =>
      [...row.querySelectorAll('.MuiTypography-caption')].filter(
        caption => caption.textContent === ''
      ).length
  )
  expect(emptyCaptions).toBe(0)

  const text = (await next.getByText(`Flat marks next ${stamp}`).boundingBox())!
  const rowBox = (await next.boundingBox())!
  expect(rowBox.height - text.height).toBeLessThan(12)
})
