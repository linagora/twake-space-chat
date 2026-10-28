/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { DetailPage } from './DetailPage'

function bodyOverflow(isInScroller: boolean): string {
  renderWithTheme(
    <DetailPage header={<p>Head</p>} isInScroller={isInScroller}>
      <p>Body</p>
    </DetailPage>
  )
  const body = screen.getByText('Body').parentElement
  return body ? getComputedStyle(body).overflowY : 'no body'
}

describe('DetailPage', () => {
  it('scrolls its body when it takes the place of the conversation', () => {
    expect(bodyOverflow(false)).toBe('auto')
  })

  it('leaves the scroll to the pane that holds it: one bar', () => {
    expect(bodyOverflow(true)).not.toBe('auto')
  })

  it('keeps its header over the field labels and badges that scroll under it', () => {
    renderWithTheme(
      <DetailPage header={<p>Head</p>} isInScroller>
        <p>Body</p>
      </DetailPage>
    )
    const header = screen.getByText('Head').parentElement
    // MUI puts the labels of text fields and the badges at 1
    expect(Number(header && getComputedStyle(header).zIndex)).toBeGreaterThan(1)
  })
})
