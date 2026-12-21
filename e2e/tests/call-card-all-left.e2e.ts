import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signedIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test(
  'in « All on the left », the card of a call the user started stands on the left, in line with the text of a message',
  { timeout: 300_000 },
  async ({ app, browser, screen }) => {
    const text = `Call card left ${String(Date.now())}`
    const roomId = await createRoom(`Call card left ${text}`, text)
    await signedIn({ app, browser, screen })
    await browser.evaluate(() => {
      localStorage.setItem(
        'twake-chat.display',
        JSON.stringify({ doNotDisturb: true, bubbleAlign: 'left' })
      )
      return true
    })
    await app.open(`/rooms/${encodeURIComponent(roomId)}`)
    await screen.getByTestId('start-call').click({ timeout: 60_000 })
    await screen.getByTestId('start-call-quiet').click()
    await expect(screen.getByTestId('call-stage')).toBeVisible({
      timeout: 60_000
    })

    const card = screen.getByTestId('call-line')
    await expect(card).toBeVisible({ timeout: 30_000 })
    await expect(card).toContainText('You started a call')
    const message = screen.getByText(text, { exact: true })
    await expect(message).toBeVisible()

    const cardBox = (await card.boundingBox())!
    const textBox = (await message.boundingBox())!
    expect(Math.abs(cardBox.x - textBox.x)).toBeLessThanOrEqual(1)
    await expectNoAxeViolations(browser)
  }
)
