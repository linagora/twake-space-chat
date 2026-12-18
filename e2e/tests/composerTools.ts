import { expect } from 'e2e'

import { type Fixtures } from './flows'

export async function unfoldFormats(scope: Fixtures['screen']): Promise<void> {
  await scope.getByTestId('composer-formatting-toggle').click()
  await expect(scope.getByTestId('composer-formatting')).toBeVisible()
}
