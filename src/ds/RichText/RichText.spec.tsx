/** @jest-environment jsdom */
import {
  act,
  createEvent,
  fireEvent,
  render,
  screen
} from '@testing-library/react'

import { type ReactElement } from 'react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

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
  it('leaves a web link unfollowed once the caller opened it elsewhere', () => {
    const onWebLinkClick = jest.fn((href: string) => href.includes('meet'))
    render(
      <RichText
        html={null}
        text="https://meet.test/abc-defg-hij and https://example.org"
        onWebLinkClick={onWebLinkClick}
      />
    )
    const [room, other] = screen.getAllByRole('link')
    if (!room || !other) throw new Error('no links')
    const onRoom = createEvent.click(room)
    fireEvent(room, onRoom)
    expect(onRoom.defaultPrevented).toBe(true)
    const onOther = createEvent.click(other)
    fireEvent(other, onOther)
    expect(onOther.defaultPrevented).toBe(false)
    expect(onWebLinkClick.mock.calls).toEqual([
      ['https://meet.test/abc-defg-hij'],
      ['https://example.org']
    ])
  })

  it('leaves a click asking for a new tab to the browser', () => {
    const onWebLinkClick = jest.fn(() => true)
    render(
      <RichText
        html={null}
        text="https://meet.test/abc-defg-hij"
        onWebLinkClick={onWebLinkClick}
      />
    )
    const link = screen.getByRole('link')
    for (const init of [
      { ctrlKey: true },
      { metaKey: true },
      { shiftKey: true }
    ]) {
      const click = createEvent.click(link, init)
      fireEvent(link, click)
      expect(click.defaultPrevented).toBe(false)
    }
    expect(onWebLinkClick).not.toHaveBeenCalled()
  })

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

describe('RichText phone numbers', () => {
  it('draws a number as a tel: link with a call and copy menu', () => {
    const onAction = jest.fn()
    const writeText = jest.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    render(
      <RichText
        html={null}
        text="Call +33 1 23 45 67 89 now"
        phone={{ callLabel: n => `Call ${n}`, copyLabel: 'Copy', onAction }}
      />
    )
    const link = screen.getByRole('link', { name: '+33 1 23 45 67 89' })
    expect(link.getAttribute('href')).toBe('tel:+33123456789')
    fireEvent.contextMenu(link)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy' }))
    expect(writeText).toHaveBeenCalledWith('+33 1 23 45 67 89')
    expect(onAction).toHaveBeenCalledWith('copy')
  })

  it('leaves the number as text without the phone prop', () => {
    render(<RichText html={null} text="Call 0612345678" />)
    expect(screen.queryByRole('link')).toBeNull()
  })
})

describe('RichText highlight', () => {
  it('marks the words in a plain text and in formatted text, never in a spoiler', () => {
    const view = (
      props: Partial<Parameters<typeof RichText>[0]>
    ): ReactElement => (
      <ThemeProvider theme={createTheme({ cssVariables: true })}>
        <RichText html={null} text="" {...props} />
      </ThemeProvider>
    )
    const { rerender, container } = render(
      view({ text: 'Hello Quentin', highlight: 'quen' })
    )
    expect(screen.getByTestId('highlight').textContent).toBe('Quen')
    rerender(
      view({
        html: '<p>a <b>quentin</b> and <a href="https://x.org">quen</a> <span data-mx-spoiler>quen</span></p>',
        highlight: 'quen'
      })
    )
    expect(screen.getAllByTestId('highlight')).toHaveLength(2)
    rerender(view({ html: '<p>quentin</p>', highlight: '' }))
    expect(container.querySelector('mark')).toBeNull()
    expect(container.textContent).toBe('quentin')
  })
})
