/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { BannerStack, type BannerItem } from './BannerStack'

const labels = {
  previousLabel: 'Previous notice',
  nextLabel: 'Next notice',
  closeLabel: 'Close'
}

const item = (key: string, priority: number): BannerItem => ({
  key,
  priority,
  content: key,
  'data-testid': key
})

describe('BannerStack', () => {
  it('shows the most urgent notice first and pages through the others', () => {
    renderWithTheme(
      <BannerStack
        items={[item('contact', 3), item('reading', 1), item('refused', 2)]}
        {...labels}
      />
    )
    const previous = screen.getByRole('button', { name: 'Previous notice' })
    const next = screen.getByRole('button', { name: 'Next notice' })
    const position = (): string | null =>
      screen.getByTestId('banner-stack-position').textContent

    expect(screen.getByTestId('reading')).not.toBeNull()
    expect(screen.queryByTestId('refused')).toBeNull()
    expect(position()).toBe('1/3')
    expect(previous.hasAttribute('disabled')).toBe(true)

    fireEvent.click(next)
    expect(screen.getByTestId('refused')).not.toBeNull()
    fireEvent.click(next)
    expect(screen.getByTestId('contact')).not.toBeNull()
    expect(position()).toBe('3/3')
    expect(next.hasAttribute('disabled')).toBe(true)

    fireEvent.click(previous)
    expect(position()).toBe('2/3')
  })

  it('shows the next notice once one is dismissed, without paging for one', () => {
    const onClose = jest.fn()
    const { rerender } = renderWithTheme(
      <BannerStack
        items={[{ ...item('refused', 2), onClose }, item('contact', 3)]}
        {...labels}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(1)

    // Its owner drops it
    rerender(<BannerStack items={[item('contact', 3)]} {...labels} />)
    expect(screen.getByTestId('contact')).not.toBeNull()
    expect(screen.queryByTestId('banner-stack-position')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Next notice' })).toBeNull()
  })

  it('renders nothing without a notice', () => {
    const { container } = renderWithTheme(
      <BannerStack items={[]} {...labels} />
    )
    expect(container.textContent).toBe('')
  })
})
