/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { preferReducedMotion } from '@/test/motion'
import { renderWithTheme } from '@/test/renderWithTheme'

import { FilterChips } from './FilterChips'

const options = [
  { value: 'a', label: 'A' },
  { value: 'b', label: 'B' }
]
const labels = { more: 'More filters', back: 'Previous filters' }

function widths(row: HTMLElement, scrollWidth: number): void {
  Object.defineProperty(row, 'scrollWidth', { value: scrollWidth })
  Object.defineProperty(row, 'clientWidth', { value: 100 })
}

describe('FilterChips', () => {
  it('shows an arrow only on the side where chips are hidden', () => {
    renderWithTheme(
      <FilterChips
        label="Views"
        data-testid="f"
        options={options}
        value="a"
        onChange={() => undefined}
        scrollLabels={labels}
      />
    )
    const row = screen.getByTestId('f')
    expect(screen.queryByLabelText('More filters')).toBeNull()
    widths(row, 300)
    fireEvent.scroll(row)
    expect(screen.getByLabelText('More filters')).toBeTruthy()
    expect(screen.queryByLabelText('Previous filters')).toBeNull()
    row.scrollLeft = 200
    fireEvent.scroll(row)
    expect(screen.queryByLabelText('More filters')).toBeNull()
    expect(screen.getByLabelText('Previous filters')).toBeTruthy()
  })

  // An arrow scrolls the row smoothly, but not for whoever asks the system to
  // reduce motion: a smooth scroll asked from script ignores the CSS of the
  // theme (Emil skills audit, Dxxx; RGAA 13.8)
  describe('its arrows', () => {
    const scrollBy = jest.fn()
    beforeEach(() => {
      scrollBy.mockClear()
      HTMLElement.prototype.scrollBy = scrollBy
    })

    const pressMore = (): void => {
      renderWithTheme(
        <FilterChips
          label="Views"
          data-testid="f"
          options={options}
          value="a"
          onChange={() => undefined}
          scrollLabels={labels}
        />
      )
      const row = screen.getByTestId('f')
      widths(row, 300)
      fireEvent.scroll(row)
      fireEvent.click(screen.getByLabelText('More filters'))
    }

    it('scroll the row at once with « reduce motion »', () => {
      preferReducedMotion(true)
      pressMore()
      expect(scrollBy).toHaveBeenCalledWith(
        expect.objectContaining({ behavior: 'auto' })
      )
    })

    it('scroll the row smoothly otherwise', () => {
      preferReducedMotion(false)
      pressMore()
      expect(scrollBy).toHaveBeenCalledWith(
        expect.objectContaining({ behavior: 'smooth' })
      )
    })
  })
})
