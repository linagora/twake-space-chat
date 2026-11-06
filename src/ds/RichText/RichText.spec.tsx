/** @jest-environment jsdom */
import { createEvent, fireEvent, render, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { RichText } from './RichText'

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

  it('opens a link to a room here, with the servers it names', () => {
    const onRoomLinkClick = jest.fn()
    const href = 'https://matrix.to/#/#docs:matrix.org?via=matrix.org'
    render(
      <RichText
        html={null}
        text={href}
        parseLink={() => ({
          kind: 'room',
          roomId: '#docs:matrix.org',
          eventId: null,
          via: ['matrix.org']
        })}
        onRoomLinkClick={onRoomLinkClick}
      />
    )
    const click = createEvent.click(screen.getByRole('link'))
    fireEvent(screen.getByRole('link'), click)

    expect(click.defaultPrevented).toBe(true)
    expect(onRoomLinkClick).toHaveBeenCalledWith('#docs:matrix.org', null, [
      'matrix.org'
    ])
  })

  it('shows a mention pill under the name the reader gave the person', () => {
    render(
      <RichText
        html={
          'Hi <a href="https://matrix.to/#/@ann:x">ann</a> and <a href="https://matrix.to/#/@bob:x">bob</a>'
        }
        text="Hi ann and bob"
        parseLink={href => ({
          kind: 'user',
          userId: href.split('#/')[1] ?? ''
        })}
        personName={userId => (userId === '@ann:x' ? 'Annie' : undefined)}
      />
    )
    expect(screen.getAllByRole('link').map(link => link.textContent)).toEqual([
      'Annie',
      'bob'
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

describe('RichText everyone', () => {
  it('draws « @room » as a pill, in text and in formatted text, never in a link', () => {
    const { container } = render(
      <RichText
        html={'<b>@room</b> hi <a href="https://x.org">@room</a>'}
        text=""
        everyone
      />
    )
    expect(container.querySelectorAll('[data-mention-room]')).toHaveLength(1)

    const plain = render(<RichText html={null} text="hey @room, ok" everyone />)
    expect(
      plain.container.querySelector('[data-mention-room]')?.textContent
    ).toBe('@room')
    const off = render(<RichText html={null} text="hey @room" />)
    expect(off.container.querySelector('[data-mention-room]')).toBeNull()
  })
})
