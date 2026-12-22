import { type Browser } from '@e2e-dev/web'
import { expect } from 'e2e'

import { findLayoutDefects } from './layout-defects'

export async function expectSaneLayout(browser: Browser): Promise<void> {
  expect(await browser.evaluate(findLayoutDefects)).toEqual([])
}

export const overflowsWidth = async (browser: Browser): Promise<boolean> =>
  (await browser.evaluate(findLayoutDefects)).some(defect =>
    defect.startsWith('document:')
  )

export async function spaceText(browser: Browser): Promise<void> {
  await browser.evaluate(() => {
    const style = document.createElement('style')
    style.textContent =
      '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }'
    document.head.append(style)
    return true
  })
}
