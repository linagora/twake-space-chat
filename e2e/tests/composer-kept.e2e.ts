import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

const GOOD_CLS = 0.15

const WATCH = `
(() => {
  const w = window
  w.__kept = { shift: 0, shiftAtMessage: null, shiftAfter: null, composer: [] }
  const note = () => {
    const field = document.querySelector('[data-testid="composer-input"]')
    const state = !field
      ? 'absent'
      : field.closest('[aria-disabled="true"]') || field.getAttribute('aria-disabled') === 'true'
        ? 'disabled'
        : 'enabled'
    const seen = w.__kept.composer
    if (seen[seen.length - 1] !== state) seen.push(state)
    if (w.__kept.shiftAtMessage === null &&
        document.querySelector('[data-testid="message"]')) {
      w.__kept.shiftAtMessage = w.__kept.shift
      setTimeout(() => { w.__kept.shiftAfter = w.__kept.shift }, 1000)
    }
  }
  new PerformanceObserver(list => {
    for (const entry of list.getEntries()) {
      if (!entry.hadRecentInput) w.__kept.shift += entry.value
    }
    note()
  }).observe({ type: 'layout-shift', buffered: true })
  new MutationObserver(note).observe(document, {
    subtree: true, childList: true, attributes: true
  })
})()
`

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test(
  'reloading inside a room, the composer never leaves once drawn and the layout shift stays good',
  { tags: ['perf'], timeout: 120_000 },
  async ({ app, browser, screen }) => {
    const name = `Kept ${String(Date.now())}`
    await createRoom(name, 'hello')
    await signIn({ app, browser, screen })
    await openRoom({ screen }, name)
    await expect(screen.getByTestId('message').first()).toBeVisible({
      timeout: 30_000
    })

    await browser.addInitScript(WATCH)
    await browser.reload()
    await expect(screen.getByTestId('message').first()).toBeVisible({
      timeout: 60_000
    })
    await expect(screen.getByTestId('composer-input')).toBeVisible()
    await new Promise(resolve => setTimeout(resolve, 1500))

    const kept = await browser.evaluate(
      () =>
        (
          window as unknown as {
            __kept: {
              shiftAfter: number | null
              composer: string[]
            }
          }
        ).__kept
    )
    const firstDrawn = kept.composer.findIndex(state => state !== 'absent')
    expect(firstDrawn).toBeGreaterThanOrEqual(0)
    expect(kept.composer.slice(firstDrawn)).not.toContain('absent')
    expect(kept.composer[kept.composer.length - 1]).toBe('enabled')
    expect(kept.shiftAfter).not.toBeNull()
    expect(kept.shiftAfter ?? 1).toBeLessThan(GOOD_CLS)
  }
)
