import { expect } from 'e2e'

import { type Fixtures } from './flows'

/**
 * The formats of the composer are folded behind « Aa » (need of 2026-11-13):
 * unfolds them in the row under the text, and waits for them.
 */
export async function unfoldFormats(scope: Fixtures['screen']): Promise<void> {
  await scope.getByTestId('composer-formatting-toggle').click()
  await expect(scope.getByTestId('composer-formatting')).toBeVisible()
}
