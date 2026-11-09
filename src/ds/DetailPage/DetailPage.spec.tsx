/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { entranceOf } from '@/test/motion'
import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { DetailPage, KeptPage } from './DetailPage'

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

  // One entrance per container (Emil skills audit, Dxxx): the side pane
  // slides in with its page already there, and a page that replaces another
  // (Edit, Permissions, then back) does not slide in from the same side
  // whichever way the user goes
  it('plays no entrance of its own: the pane that opens carries it', () => {
    renderWithTheme(
      <DetailPage header={<p>Head</p>} data-testid="page">
        <p>Body</p>
      </DetailPage>
    )

    expect(entranceOf(screen.getByTestId('page'))).toBeNull()
  })
})

describe('KeptPage', () => {
  function renderKept(isHidden: boolean): {
    scroller: HTMLElement
    rerender: (isHidden: boolean) => void
  } {
    const page = (hidden: boolean): ReactElement => (
      <div data-testid="scroller" style={{ overflowY: 'auto' }}>
        <KeptPage isHidden={hidden}>
          <input data-testid="kept" />
        </KeptPage>
      </div>
    )
    const { rerender } = renderWithTheme(page(isHidden))
    return {
      scroller: screen.getByTestId('scroller'),
      rerender: hidden => {
        rerender(themed(page(hidden)))
      }
    }
  }

  it('keeps what it holds while hidden, out of sight', () => {
    const { rerender } = renderKept(false)
    const kept = screen.getByTestId<HTMLInputElement>('kept')
    fireEvent.change(kept, { target: { value: 'typed' } })

    rerender(true)
    expect(kept.isConnected).toBe(true)
    expect(getComputedStyle(kept.parentElement as Element).display).toBe('none')

    rerender(false)
    expect(screen.getByTestId<HTMLInputElement>('kept').value).toBe('typed')
    expect(getComputedStyle(kept.parentElement as Element).display).toBe(
      'contents'
    )
  })

  it('leaves the top of the pane to what replaces it, and finds its place again', () => {
    const { scroller, rerender } = renderKept(false)
    expect(scroller.scrollTop).toBe(0)
    scroller.scrollTop = 400
    fireEvent.scroll(scroller)

    rerender(true)
    expect(scroller.scrollTop).toBe(0)

    // The page shown in its place scrolls: not the place of this one
    scroller.scrollTop = 50
    fireEvent.scroll(scroller)

    rerender(false)
    expect(scroller.scrollTop).toBe(400)
  })
})
