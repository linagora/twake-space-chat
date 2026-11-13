/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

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

  it('draws a ghost, no picture and no initials, when it is one', () => {
    const { container } = renderWithTheme(
      <NameAvatar name="Alice Martin" size={32} src="blob:pic" ghost />
    )

    expect(screen.getByTestId('ghost-avatar')).toBeTruthy()
    expect(container.querySelector('img')).toBeNull()
    expect(screen.queryByText('AM')).toBeNull()
  })

  it('draws no ghost by default', () => {
    renderWithTheme(<NameAvatar name="Alice Martin" size={32} />)

    expect(screen.queryByTestId('ghost-avatar')).toBeNull()
  })
})
