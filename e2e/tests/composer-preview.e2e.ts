import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { type Fixtures, openRoom, signIn } from './flows'
import { createRoom } from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

/**
 * Settings › Appearance › « Markdown preview » (Clément, 2026-11-25): the eye
 * of the composer shows only once it is on, a choice of the device, off by
 * default. Two cards, « Off » and « On », each with its picture (Clément,
 * 2026-11-25, later). Each test that turns it on turns it off again before
 * it ends: the browser keeps it for the tests that follow.
 */
async function setMarkdownPreview(
  { screen }: Pick<Fixtures, 'screen'>,
  on: boolean
): Promise<void> {
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  const card = screen.getByTestId(
    on ? 'markdown-preview-on' : 'markdown-preview-off'
  )
  await expect(card).toBeAttached({ timeout: 30_000 })
  await card.click()
  await expect(card).toBeChecked()
}

// Hidden by default (Clément, 2026-11-25): no eye until the user turns
// « Markdown preview » on in Settings › Appearance, then the eye is there
// without a reload; off again, it leaves.
test('the eye of the preview shows only once « Markdown preview » is on in the settings', async ({
  app,
  browser,
  screen
}) => {
  const name = `Preview setting ${String(Date.now())}`
  await createRoom(name, 'Is the eye there?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')

  // Off on a device that never chose: no eye, even with Markdown typed
  await input.click()
  await input.pressSequentially('Salut **ça va** ?')
  await expect(screen.getByTestId('composer-formatting-toggle')).toBeVisible()
  await expect(screen.getByTestId('composer-preview-toggle')).toHaveCount(0)

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  const off = screen.getByTestId('markdown-preview-off')
  const on = screen.getByTestId('markdown-preview-on')
  await expect(off).toBeAttached({ timeout: 30_000 })
  await expect(off).toBeChecked()
  await expect(on).not.toBeChecked()
  await on.click()
  await expect(on).toBeChecked()

  await screen.getByTestId('nav-chat').click()
  await openRoom({ screen }, name)
  const eye = screen.getByTestId('composer-preview-toggle')
  await expect(eye).toBeVisible()
  // The draft typed before may come back: the field holds this alone
  await screen.getByTestId('composer-input').fill('**oui**')
  await eye.click()
  await expect(screen.getByTestId('composer-preview')).toHaveText('oui')

  // Off again: the eye leaves
  await setMarkdownPreview({ screen }, false)
  await screen.getByTestId('nav-chat').click()
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('composer-input')).toBeVisible()
  await expect(screen.getByTestId('composer-preview-toggle')).toHaveCount(0)
  await expect(screen.getByTestId('composer-preview')).toHaveCount(0)
})

// The Markdown preview of the composer (asked by Clément, 2026-11-25): the
// eye, once « Markdown preview » is on, shows the message as the bubble
// will, read-only; pressed again, the raw Markdown is back, unchanged, the
// caret in the field.
test('the eye shows the message rendered, then gives the raw Markdown back to edit', async ({
  app,
  browser,
  screen
}) => {
  const name = `Composer preview ${String(Date.now())}`
  await createRoom(name, 'Preview before sending')
  await signIn({ app, browser, screen })
  await setMarkdownPreview({ screen }, true)
  await screen.getByTestId('nav-chat').click()
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')
  const eye = screen.getByTestId('composer-preview-toggle')

  // Nothing to preview yet
  await expect(eye).toBeVisible()
  await expect(eye).toBeDisabled()

  await input.click()
  await input.pressSequentially('Salut **ça va** ?')
  await expect(input).toHaveText('Salut **ça va** ?')
  await expect(eye).toBeEnabled()
  await expect(eye).toHaveAttribute('aria-pressed', 'false')

  await eye.click()
  const preview = screen.getByTestId('composer-preview')
  await expect(eye).toHaveAttribute('aria-pressed', 'true')
  await expect(preview).toBeVisible()
  await expect(preview).toHaveText('Salut ça va ?')
  await expect(screen.getByTestId('composer-input')).toHaveCount(0)
  // Bold shown as bold, as the bubble draws it
  expect(
    await browser.evaluate(
      () =>
        document.querySelector('[data-testid="composer-preview"] strong')
          ?.textContent ?? null
    )
  ).toBe('ça va')

  await eye.click()
  await expect(eye).toHaveAttribute('aria-pressed', 'false')
  await expect(screen.getByTestId('composer-preview')).toHaveCount(0)
  await expect(screen.getByTestId('composer-input')).toHaveText(
    'Salut **ça va** ?'
  )
  await expect(screen.getByTestId('composer-input')).toBeFocused()

  // A click on the preview goes back to editing too
  await eye.click()
  await screen.getByTestId('composer-preview').click()
  await expect(screen.getByTestId('composer-input')).toBeFocused()
  await expect(screen.getByTestId('composer-input')).toHaveText(
    'Salut **ça va** ?'
  )

  // Sent from the preview: the message goes, the preview is off
  await eye.click()
  await screen.getByTestId('composer-send').click()
  await expect(
    screen.getByTestId('message').filter({ hasText: 'ça va' })
  ).toBeVisible()
  await expect(screen.getByTestId('composer-preview')).toHaveCount(0)
  await expect(eye).toHaveAttribute('aria-pressed', 'false')
  await expect(eye).toBeDisabled()

  await setMarkdownPreview({ screen }, false)
})

// Clément, 2026-11-25 (reverses D807, back to D803): the eye sits in the row
// of the tool buttons, right after « Aa », before the smiley, under the
// text; nothing at the top right of the text any more. The classic layout
// has no « Aa »: the eye ends its formats bar, over the text.
test('the eye sits in the row of tools right after « Aa », and ends the formats bar of the classic composer', async ({
  app,
  browser,
  screen
}) => {
  const name = `Preview eye ${String(Date.now())}`
  await createRoom(name, 'Where the eye is')
  await signIn({ app, browser, screen })
  await setMarkdownPreview({ screen }, true)
  await screen.getByTestId('nav-chat').click()
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')
  await input.click()
  await input.pressSequentially('Salut **ça va** ?')
  const eye = screen.getByTestId('composer-preview-toggle')
  await expect(eye).toBeEnabled()

  const aa = (await screen
    .getByTestId('composer-formatting-toggle')
    .boundingBox())!
  const emoji = (await screen.getByTestId('composer-emoji').boundingBox())!
  const text = (await input.boundingBox())!
  const before = (await eye.boundingBox())!
  // One row with « Aa »: same middle line, under the text
  const middle = (box: { y: number; height: number }): number =>
    box.y + box.height / 2
  expect(Math.abs(middle(before) - middle(aa))).toBeLessThanOrEqual(2)
  expect(before.y).toBeGreaterThanOrEqual(text.y + text.height - 1)
  // Right after « Aa », before the smiley, nothing between them
  expect(before.x).toBeGreaterThanOrEqual(aa.x + aa.width - 1)
  expect(before.x - (aa.x + aa.width)).toBeLessThan(12)
  expect(before.x + before.width).toBeLessThanOrEqual(emoji.x + 1)

  // On: the eye stays in its place, to go back
  await eye.click()
  await expect(screen.getByTestId('composer-preview')).toBeVisible()
  const during = (await eye.boundingBox())!
  expect(Math.abs(during.x - before.x)).toBeLessThanOrEqual(1)
  await eye.click()
  await expect(screen.getByTestId('composer-input')).toBeVisible()

  // The classic composer: the eye at the end of the formats bar, over the text
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('composer-style-classic').click()
  await expect(screen.getByTestId('composer-style-classic')).toBeChecked()
  await screen.getByTestId('nav-chat').click()
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('composer-formatting')).toBeVisible()
  const classicEye = (await screen
    .getByTestId('composer-preview-toggle')
    .boundingBox())!
  const lastFormat = (await screen
    .getByTestId('format-code_block')
    .boundingBox())!
  const classicText = (await screen
    .getByTestId('composer-input')
    .boundingBox())!
  expect(classicEye.x).toBeGreaterThanOrEqual(
    lastFormat.x + lastFormat.width - 1
  )
  expect(Math.abs(middle(classicEye) - middle(lastFormat))).toBeLessThanOrEqual(
    2
  )
  expect(classicEye.y + classicEye.height).toBeLessThanOrEqual(
    classicText.y + 1
  )

  // Back to the defaults for the tests that follow in this browser
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('composer-style-new').click()
  await expect(screen.getByTestId('composer-style-new')).toBeChecked()
  await screen.getByTestId('markdown-preview-off').click()
  await expect(screen.getByTestId('markdown-preview-off')).toBeChecked()
})

// Clément, 2026-11-25 (later): « Markdown preview » shows what it does, as
// the other choices of the page: two cards, « Off » with the Markdown as
// typed, « On » with the message formatted as the eye draws it. The cards
// are pictures: inert, nothing in them is read or takes the focus.
test('« Markdown preview » is two cards, « On » showing the message formatted', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  const off = screen.getByTestId('markdown-preview-off')
  await expect(off).toBeAttached({ timeout: 30_000 })
  await expect(off).toBeChecked()
  await expect(
    screen.getByRole('switch', { name: 'Markdown preview' })
  ).toHaveCount(0)

  const pictures = await browser.evaluate(() => {
    const pictureOf = (testId: string): Element | null =>
      document
        .querySelector(`[data-testid="${testId}"]`)
        ?.closest('label')
        ?.querySelector('[inert]') ?? null
    const offPicture = pictureOf('markdown-preview-off')
    const onPicture = pictureOf('markdown-preview-on')
    const formatted = onPicture?.querySelector(
      '[data-testid="composer-preview"]'
    )
    return {
      offText: offPicture?.textContent ?? null,
      offFormatted: offPicture?.querySelector('strong, em') !== null,
      onBold: formatted?.querySelector('strong')?.textContent ?? null,
      onItalic: formatted?.querySelector('em')?.textContent ?? null,
      // Side by side on a wide screen, each picture in sight
      offShown: (offPicture?.getBoundingClientRect().height ?? 0) > 0,
      onShown: (onPicture?.getBoundingClientRect().height ?? 0) > 0
    }
  })
  expect(pictures.offText).toContain('**bold**')
  expect(pictures.offFormatted).toBe(false)
  expect(pictures.onBold).toBe('bold')
  expect(pictures.onItalic).toBe('italic')
  expect(pictures.offShown).toBe(true)
  expect(pictures.onShown).toBe(true)

  // Choosing a card is choosing: « On », then back to « Off » for the tests
  // that follow in this browser
  await screen.getByTestId('markdown-preview-on').click()
  await expect(screen.getByTestId('markdown-preview-on')).toBeChecked()
  await expect(off).not.toBeChecked()
  await off.click()
  await expect(off).toBeChecked()
})

// « / » at the start of a line lists the block formats (Quentin, 2026-11-25):
// « /code » then Enter opens the code card of D35, nothing is sent.
test('« /code » then Enter opens the code card, nothing sent', async ({
  app,
  browser,
  screen
}) => {
  const name = `Slash formats ${String(Date.now())}`
  await createRoom(name, 'Formats after a slash')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')

  await input.click()
  await input.pressSequentially('/code')
  await expect(screen.getByRole('listbox')).toBeVisible()
  await expect(screen.getByRole('option', { name: /Code block/ })).toBeVisible()
  await input.press('Enter')

  await expect(screen.getByRole('listbox')).toHaveCount(0)
  await expect(screen.getByTestId('composer-code-card')).toBeVisible()
  await expect(screen.getByTestId('composer-code')).toBeFocused()
  await expect(screen.getByTestId('composer-input')).not.toContainText('/code')
  await expect(
    screen.getByTestId('message').filter({ hasText: '/code' })
  ).toHaveCount(0)
})
