// « All on the left » aligned on the Figma (Clément, 2026-12-09), flat rows
// only: the name of the author bold and in the text colour; a reaction of one
// person shows its number; an « Add a reaction » button follows the pills and
// opens the emoji picker; a following message has no time at all, not even on
// hover. Written for the nightly run, not run by hand.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('with all bubbles on the left, the name is bold in the text colour, a reaction shows its number with an add button after it, and a following message has no time', async fixtures => {
  const { screen, browser, app } = fixtures
  const stamp = String(Date.now())
  const room = `Flat figma ${stamp}`
  const root = `Figma root ${stamp}`
  const next = `Figma next ${stamp}`
  await createRoom(room, root, [next])
  await signIn(fixtures)
  await browser.evaluate(() => {
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ doNotDisturb: true, bubbleAlign: 'left' })
    )
    return true
  })
  await app.open('/')
  await openRoom(fixtures, room)

  const first = screen.getByTestId('message').filter({ hasText: root })
  await expect(first).toBeVisible({ timeout: 30_000 })

  // 1. The name: bold, in the text colour (not the blue of the app)
  const name = first
    .getByTestId('message-header')
    .getByTestId('message-author')
    .first()
  await expect(name).toBeVisible()
  const style = await name.evaluate(node => {
    const label = node.querySelector('.MuiTypography-root') ?? node
    const computed = getComputedStyle(label)
    const body = getComputedStyle(document.body)
    return {
      weight: computed.fontWeight,
      colour: computed.color,
      body: body.color
    }
  })
  expect(Number(style.weight)).toBeGreaterThanOrEqual(600)
  expect(style.colour).toBe(style.body)

  // 2. One person's reaction shows « 😊 1 »
  await first.getByTestId('message-hover').hover()
  await first.getByTestId('quick-reaction').first().click()
  const pill = first.getByTestId('reaction')
  await expect(pill).toBeVisible()
  await expect(pill).toContainText('1')

  // 3. « Add a reaction » stands right after the pill and opens the picker
  const add = first.getByRole('button', { name: 'Add a reaction' })
  await expect(add).toBeVisible()
  const pillBox = (await pill.boundingBox())!
  const addBox = (await add.boundingBox())!
  expect(addBox.x).toBeGreaterThanOrEqual(pillBox.x + pillBox.width - 1)
  expect(Math.abs(addBox.y - pillBox.y)).toBeLessThan(pillBox.height)
  await add.click()
  const picker = screen.getByRole('textbox', { name: 'More reactions' })
  await expect(picker).toBeVisible()
  await picker.press('Escape')

  // 4. A following message: no time in its row, even hovered
  const following = screen.getByTestId('message').filter({ hasText: next })
  await expect(following).toBeVisible()
  await following.hover()
  await expect(following.getByTestId('message-time')).toHaveCount(0)
})
