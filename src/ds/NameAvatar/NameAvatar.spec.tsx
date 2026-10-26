/** @jest-environment jsdom */
import { renderWithTheme } from '@/test/renderWithTheme'

import { NameAvatar } from './NameAvatar'

describe('NameAvatar', () => {
  it('hides its initials from screen readers', () => {
    const { container } = renderWithTheme(
      <NameAvatar name="Alice Martin" size={32} />
    )
    const initials = [...container.querySelectorAll('span')].find(
      span => span.textContent === 'AM'
    )
    expect(initials?.getAttribute('aria-hidden')).toBe('true')
  })
})
