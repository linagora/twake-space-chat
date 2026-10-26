/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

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
})
