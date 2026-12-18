import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { cssOf, openRoom, signIn } from './flows'
import { aliceSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const MESSAGES = 30

test('on a phone the composer is one row until the field is tapped, and the conversation floats behind it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Mobile composer ${stamp}`
  const roomId = await createRoom(name, 'Top of the room')
  for (let index = 0; index < MESSAGES; index += 1) {
    await aliceSays(roomId, `Line ${String(index)} ${stamp}`)
  }
  await browser.setViewport({ width: 390, height: 844 })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')
  await expect(input).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('timeline')).toContainText(
    `Line 29 ${stamp}`,
    { timeout: 30_000 }
  )

  await expect(screen.getByTestId('composer-attach')).toBeVisible()
  await expect(screen.getByTestId('composer-voice')).toBeVisible()
  await expect(screen.getByTestId('composer-emoji')).toHaveCount(0)
  await expect(screen.getByTestId('composer-formatting-toggle')).toHaveCount(0)
  await expect(screen.getByTestId('scribe-toggle')).toHaveCount(0)
  const collapsed = (await screen.getByTestId('composer').boundingBox())!.height

  const geometry = await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')!
    const composer = document.querySelector('[data-testid="composer"]')!
    timeline.scrollTop = timeline.scrollHeight
    const bubbles = timeline.querySelectorAll('[data-testid="message-bubble"]')
    return {
      timelineBottom: timeline.getBoundingClientRect().bottom,
      composerTop: composer.getBoundingClientRect().top,
      lastBottom: bubbles[bubbles.length - 1]!.getBoundingClientRect().bottom
    }
  })
  expect(geometry.timelineBottom).toBeGreaterThan(geometry.composerTop)
  expect(geometry.lastBottom).toBeLessThanOrEqual(geometry.composerTop + 1)

  const hasFade = await browser.evaluate(() => {
    const top = document
      .querySelector('[data-testid="composer"]')!
      .getBoundingClientRect().top
    return [...document.querySelectorAll('*')].some(element => {
      const rect = element.getBoundingClientRect()
      const style = getComputedStyle(element)
      return (
        rect.width >= 300 &&
        rect.top < top + 8 &&
        rect.bottom > top - 48 &&
        `${style.backgroundImage} ${style.maskImage}`.includes(
          'linear-gradient'
        )
      )
    })
  })
  expect(hasFade).toBe(true)

  await input.click()
  await expect(screen.getByTestId('composer-emoji')).toBeVisible()
  await expect(screen.getByTestId('composer-formatting-toggle')).toBeVisible()
  await expect(screen.getByTestId('composer-attach')).toBeVisible()
  const expanded = (await screen.getByTestId('composer').boundingBox())!.height
  expect(expanded).toBeGreaterThan(collapsed)

  await screen.getByTestId('composer-emoji').click()
  await expect(screen.getByRole('dialog')).toBeVisible()
  await browser.keyboard.press('Escape')

  await input.fill('hello')
  await screen.getByTestId('timeline').click()
  await expect(screen.getByTestId('composer-emoji')).toBeVisible()
  await input.fill('')
  await screen.getByTestId('timeline').click()
  await expect(screen.getByTestId('composer-emoji')).toHaveCount(0)
})

test('on a phone the collapsed field is a 28 px pill with a centred placeholder, and « + », the microphone and the Scribe icon keep their place and colour once expanded', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Mobile polish ${stamp}`
  await createRoom(name, `Polish ${stamp}`)
  await browser.setViewport({ width: 390, height: 844 })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')
  await expect(input).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('composer-voice')).toBeVisible()

  const pill = await browser.evaluate(() => {
    const field = document.querySelector('[data-testid="composer-field"]')!
    const text = document.querySelector('[data-testid="composer-input"]')!
    const plus = document.querySelector('[data-testid="composer-attach"]')!
    const box = field.getBoundingClientRect()
    const line = text.getBoundingClientRect()
    const own = getComputedStyle(text)
    const lineTop = line.top + parseFloat(own.paddingTop)
    const lineBottom = line.bottom - parseFloat(own.paddingBottom)
    const lineCentre = (lineTop + lineBottom) / 2
    const plusBox = plus.getBoundingClientRect()
    return {
      radius: getComputedStyle(field).borderTopLeftRadius,
      offCentre: Math.abs(lineCentre - (box.top + box.height / 2)),
      offPlusAxis: Math.abs(lineCentre - (plusBox.top + plusBox.height / 2)),
      spaceAfterPlus: line.left + parseFloat(own.paddingLeft) - plusBox.right
    }
  })
  expect(pill.radius).toBe('28px')
  expect(pill.offCentre).toBeLessThanOrEqual(0.5)
  expect(pill.offPlusAxis).toBeLessThanOrEqual(0.5)
  expect(Math.abs(pill.spaceAfterPlus - 8)).toBeLessThanOrEqual(0.5)
  const plusBefore = (await screen
    .getByTestId('composer-attach')
    .boundingBox())!
  const micBefore = (await screen.getByTestId('composer-voice').boundingBox())!

  await input.click()
  await expect
    .poll(
      () =>
        cssOf(
          { browser },
          '[data-testid="composer-field"]',
          'border-top-left-radius'
        ),
      {
        timeout: 5000
      }
    )
    .toBe('22px')
  await browser.evaluate(() => (document.activeElement as HTMLElement).blur())
  await expect
    .poll(
      () =>
        cssOf(
          { browser },
          '[data-testid="composer-field"]',
          'border-top-left-radius'
        ),
      {
        timeout: 5000
      }
    )
    .toBe('28px')

  await input.click()
  await expect(screen.getByTestId('scribe-toggle')).toBeVisible()
  const plusAfter = (await screen.getByTestId('composer-attach').boundingBox())!
  const micAfter = (await screen.getByTestId('composer-voice').boundingBox())!
  expect(plusAfter.x).toBeCloseTo(plusBefore.x, 0)
  expect(micAfter.x).toBeCloseTo(micBefore.x, 0)
  const colours = await browser.evaluate(() => {
    const probe = document.createElement('i')
    probe.style.color = 'var(--mui-palette-primary-main)'
    document.body.append(probe)
    const primary = getComputedStyle(probe).color
    probe.remove()
    return {
      scribe: getComputedStyle(
        document.querySelector('[data-testid="scribe-toggle"]')!
      ).color,
      primary
    }
  })
  expect(colours.scribe).toBe(colours.primary)
})
