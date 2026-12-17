import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('with all bubbles on the left, the name is bold in the text colour, a reaction shows its number with an add button after it, and a following message has no time', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Flat figma ${stamp}`
  const root = `Figma root ${stamp}`
  const next = `Figma next ${stamp}`
  await createRoom(room, root, [next])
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

  const first = screen.getByTestId('message').filter({ hasText: root })
  await expect(first).toBeVisible({ timeout: 30_000 })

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

  await first.getByTestId('message-hover').hover()
  await first.getByTestId('quick-reaction').first().click()
  const pill = first.getByTestId('reaction')
  await expect(pill).toBeVisible()
  await expect(pill).toContainText('1')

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

  const following = screen.getByTestId('message').filter({ hasText: next })
  await expect(following).toBeVisible()
  await following.hover()
  await expect(following.getByTestId('message-time')).toHaveCount(0)
})
