/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react'

import { RichText } from './RichText'

describe('RichText link preview', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  const renderText = (text: string): void => {
    render(
      <RichText
        html={null}
        text={text}
        renderLinkPreview={href => <span>preview of {href}</span>}
      />
    )
  }

  it('shows the preview of a web link after a short hover, and Escape hides it', () => {
    renderText('see https://example.org/page')
    const link = screen.getByRole('link')
    fireEvent.mouseOver(link)
    expect(screen.queryByRole('tooltip')).toBeNull()
    act(() => {
      jest.advanceTimersByTime(500)
    })
    expect(screen.getByRole('tooltip').textContent).toBe(
      'preview of https://example.org/page'
    )
    expect(link.getAttribute('aria-describedby')).toBe(
      screen.getByRole('tooltip').id
    )
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('asks nothing of a pointer only passing by', () => {
    renderText('see https://example.org')
    const link = screen.getByRole('link')
    fireEvent.mouseOver(link)
    act(() => {
      jest.advanceTimersByTime(200)
    })
    fireEvent.mouseOut(link)
    act(() => {
      jest.advanceTimersByTime(1000)
    })
    expect(screen.queryByRole('tooltip')).toBeNull()
  })
})

describe('RichText links', () => {
  it('opens a plain-text link in a new tab, without opener', () => {
    render(<RichText html={null} text="go www.example.org" />)
    const link = screen.getByRole('link')
    expect(link.getAttribute('href')).toBe('https://www.example.org')
    expect(link.textContent).toBe('www.example.org')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noreferrer noopener')
  })

  it('links a bare address in a formatted message', () => {
    render(
      <RichText html="<p>see https://a.b/c</p>" text="see https://a.b/c" />
    )
    const link = screen.getByRole('link')
    expect(link.getAttribute('href')).toBe('https://a.b/c')
    expect(link.getAttribute('target')).toBe('_blank')
  })
})
