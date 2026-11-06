import { type Browser } from '@e2e-dev/web'
import { expect } from 'e2e'

import { findLayoutDefects } from './layout-defects'

/**
 * Fails with each layout defect on screen (overflow across, controls over
 * each other, text cut without an ellipsis, controls out of reach), as
 * expectNoAxeViolations (tests/a11y.ts) fails with each violation. The
 * checks and what they leave out are in tests/layout-defects.js. Used by
 * tests/responsive.e2e.ts only until a nightly has shown it raises no false
 * alarm.
 */
export async function expectSaneLayout(browser: Browser): Promise<void> {
  expect(await browser.evaluate(findLayoutDefects)).toEqual([])
}

/** Content wider than the screen: a horizontal scroll (RGAA 10.11). */
export const overflowsWidth = async (browser: Browser): Promise<boolean> =>
  (await browser.evaluate(findLayoutDefects)).some(defect =>
    defect.startsWith('document:')
  )

/**
 * The text spacing of WCAG 1.4.12, as its bookmarklet sets it: no content
 * may be lost with it. Stays until the page reloads.
 * https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html
 */
export async function spaceText(browser: Browser): Promise<void> {
  await browser.evaluate(() => {
    const style = document.createElement('style')
    style.textContent =
      '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }'
    document.head.append(style)
    return true
  })
}
