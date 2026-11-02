/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { CappedList } from './CappedList'

const labels = { more: 'Show more', less: 'Show less' }
const rows = (count: number): ReactElement[] =>
  Array.from({ length: count }, (_, index) => (
    <li key={index}>{`Room ${String(index)}`}</li>
  ))
const shown = (): number => screen.queryAllByRole('listitem').length
const toggle = (): HTMLElement => screen.getByTestId('capped-list-toggle')

describe('CappedList', () => {
  it('shows every row, without a button, when they fit', () => {
    renderWithTheme(<CappedList rows={rows(5)} labels={labels} />)
    expect(shown()).toBe(5)
    expect(screen.queryByTestId('capped-list-toggle')).toBeNull()
  })

  it('shows more by steps, then less', () => {
    renderWithTheme(<CappedList rows={rows(20)} labels={labels} />)
    expect(shown()).toBe(5)
    fireEvent.click(toggle())
    expect(shown()).toBe(15)
    expect(toggle().textContent).toBe('Show more')
    fireEvent.click(toggle())
    expect(shown()).toBe(20)
    expect(toggle().textContent).toBe('Show less')
    fireEvent.click(toggle())
    expect(shown()).toBe(5)
  })

  it('keeps the open room shown, and its rows once another one opens', () => {
    const { rerender } = renderWithTheme(
      <CappedList rows={rows(20)} keepRows={12} labels={labels} />
    )
    expect(shown()).toBe(12)
    rerender(
      themed(<CappedList rows={rows(20)} keepRows={1} labels={labels} />)
    )
    expect(shown()).toBe(12)
  })

  it('offers nothing to fold when the open room is the last one', () => {
    renderWithTheme(<CappedList rows={rows(8)} keepRows={8} labels={labels} />)
    expect(shown()).toBe(8)
    expect(screen.queryByTestId('capped-list-toggle')).toBeNull()
  })
})
