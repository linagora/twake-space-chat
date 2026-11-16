/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { DialogBody } from './DialogBody'

describe('DialogBody', () => {
  it('has one padding on its four sides, not less above and below', () => {
    renderWithTheme(
      <DialogBody>
        <p>Body</p>
      </DialogBody>
    )

    const body = screen.getByText('Body').parentElement
    expect(body).not.toBeNull()
    if (!body) return
    const { padding } = getComputedStyle(body)
    // One value: the same on the four sides (a shorthand of 2 values or more
    // would differ between top/bottom and left/right)
    expect(padding).not.toBe('')
    expect(padding.replace(/\([^)]*\)/g, '')).not.toMatch(/\s/)
  })
})
