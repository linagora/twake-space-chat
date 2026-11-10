/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { ConfirmDialog } from './ConfirmDialog'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const props = {
  'data-testid': 'leave-room-confirm',
  title: 'Leave?',
  text: 'Sure?',
  confirmLabel: 'Leave',
  onConfirm: jest.fn(),
  onClose: jest.fn()
}

describe('ConfirmDialog', () => {
  it('builds nothing while closed and shows at its opening', () => {
    const { rerender } = renderWithTheme(
      <ConfirmDialog open={false} {...props} />
    )
    expect(screen.queryByRole('dialog')).toBeNull()
    rerender(themed(<ConfirmDialog open {...props} />))
    expect(screen.getByRole('dialog', { name: 'Leave?' })).toBeTruthy()
  })
})
