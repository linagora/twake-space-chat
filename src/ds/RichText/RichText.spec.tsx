/** @jest-environment jsdom */
import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from '@testing-library/react'
import { Profiler, type ReactElement } from 'react'

import {
  createTheme,
  overlayThemeOptions,
  ThemeProvider
} from '@linagora/twake-mui'

import { longestFadeOrMove, withAncestors } from '@/test/motion'

import { RichText } from './RichText'

describe('RichText tables', () => {
  it('shows the table of a message as a table, with its headers and its cells', () => {
    render(
      <RichText
        html="<p>Status</p><table><thead><tr><th>Name</th><th>State</th></tr></thead><tbody><tr><td>dev</td><td>up</td></tr><tr><td>ng</td><td>down</td></tr></tbody></table>"
        text="Status"
      />
    )

    const table = within(screen.getByRole('table'))
    expect(
      table.getAllByRole('columnheader').map(header => header.textContent)
    ).toEqual(['Name', 'State'])
    expect(table.getAllByRole('cell').map(cell => cell.textContent)).toEqual([
      'dev',
      'up',
      'ng',
      'down'
    ])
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

// Clément, 2026-11-25: an e-mail written in a message is clickable. A click
// writes to it in the mail composer of the app; a right click (or Shift+F10)
// offers « Compose an e-mail » and « Open in Mail », a new message to it in
// Twake Mail, in a new tab.
describe('RichText e-mail addresses', () => {
  const mailHref = (address: string): string =>
    `https://mail.test/mailto/?uri=${encodeURIComponent(`mailto:${address}`)}`
  const emailProp = (
    onCompose: (address: string) => void
  ): {
    composeLabel: string
    openInMailLabel: string
    mailHref: (address: string) => string
    onCompose: (address: string) => void
  } => ({
    composeLabel: 'Compose an e-mail',
    openInMailLabel: 'Open in Mail',
    mailHref,
    onCompose
  })
  const FORMATTED =
    '<p>write to bob@linagora.com or <a href="mailto:ann@twake.test">Ann</a></p>'

  it('writes to an address of a plain text on a click, without following the link', () => {
    const onCompose = jest.fn()
    render(
      <RichText
        html={null}
        text="write to bob.smith+x@linagora.com."
        email={emailProp(onCompose)}
      />
    )
    const link = screen.getByRole('link', { name: 'bob.smith+x@linagora.com' })
    expect(link.getAttribute('data-testid')).toBe('message-email')
    const click = createEvent.click(link)
    fireEvent(link, click)
    expect(click.defaultPrevented).toBe(true)
    expect(onCompose.mock.calls).toEqual([['bob.smith+x@linagora.com']])
  })

  it('writes to an address of a formatted message on a click, a mailto: link of the sender too', () => {
    const onCompose = jest.fn()
    render(
      <RichText
        html={FORMATTED}
        text="write to bob@linagora.com or Ann"
        email={emailProp(onCompose)}
      />
    )
    for (const name of ['bob@linagora.com', 'Ann']) {
      const link = screen.getByRole('link', { name })
      const click = createEvent.click(link)
      fireEvent(link, click)
      expect(click.defaultPrevented).toBe(true)
    }
    expect(onCompose.mock.calls).toEqual([
      ['bob@linagora.com'],
      ['ann@twake.test']
    ])
  })

  it('leaves a click asking for a new tab to the browser', () => {
    const onCompose = jest.fn()
    render(
      <RichText
        html={null}
        text="bob@linagora.com"
        email={emailProp(onCompose)}
      />
    )
    const link = screen.getByRole('link', { name: 'bob@linagora.com' })
    for (const init of [
      { ctrlKey: true },
      { metaKey: true },
      { shiftKey: true }
    ]) {
      const click = createEvent.click(link, init)
      fireEvent(link, click)
      expect(click.defaultPrevented).toBe(false)
    }
    expect(onCompose).not.toHaveBeenCalled()
  })

  it.each([
    ['a plain text', null, 'bob@linagora.com', 'bob@linagora.com'],
    ['a formatted message', FORMATTED, 'bob@linagora.com', 'bob@linagora.com'],
    ['a mailto: link of the sender', FORMATTED, 'Ann', 'ann@twake.test']
  ])(
    'offers to compose or to open in Mail on a right click, in %s',
    (_case, html, name, address) => {
      const onCompose = jest.fn()
      render(
        <RichText
          html={html}
          text="write to bob@linagora.com or Ann"
          email={emailProp(onCompose)}
        />
      )
      const link = screen.getByRole('link', { name })
      const menu = createEvent.contextMenu(link)
      fireEvent(link, menu)
      expect(menu.defaultPrevented).toBe(true)

      const open = screen.getByRole('menuitem', { name: 'Open in Mail' })
      expect(open.getAttribute('href')).toBe(mailHref(address))
      expect(open.getAttribute('target')).toBe('_blank')
      expect(open.getAttribute('rel')).toMatch(/noopener/)
      expect(open.getAttribute('data-testid')).toBe('message-email-open-mail')
      expect(onCompose).not.toHaveBeenCalled()

      const compose = screen.getByRole('menuitem', {
        name: 'Compose an e-mail'
      })
      expect(compose.getAttribute('data-testid')).toBe('message-email-compose')
      fireEvent.click(compose)
      expect(onCompose.mock.calls).toEqual([[address]])
    }
  )

  it('closes the menu once « Compose an e-mail » is chosen', async () => {
    render(
      <RichText
        html={null}
        text="bob@linagora.com"
        email={emailProp(jest.fn())}
      />
    )
    fireEvent.contextMenu(
      screen.getByRole('link', { name: 'bob@linagora.com' })
    )
    fireEvent.click(screen.getByRole('menuitem', { name: 'Compose an e-mail' }))
    await waitFor(() => {
      expect(screen.queryByRole('menuitem')).toBeNull()
    })
  })

  it('opens the menu from the keyboard, its first item focused, and Escape closes it without writing', async () => {
    const onCompose = jest.fn()
    render(
      <RichText
        html={null}
        text="bob@linagora.com"
        email={emailProp(onCompose)}
      />
    )
    const link = screen.getByRole('link', { name: 'bob@linagora.com' })
    link.focus()
    // Shift+F10 and the context-menu key fire contextmenu on the focused link
    fireEvent.contextMenu(link)
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole('menuitem', { name: 'Compose an e-mail' })
      )
    })
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    await waitFor(() => {
      expect(screen.queryByRole('menuitem')).toBeNull()
    })
    expect(onCompose).not.toHaveBeenCalled()
  })

  // Only an address writes: a web link and the text around stay as they were
  const WEB = {
    plain: 'see https://meet.test/abc and https://example.org, or plain words',
    formatted:
      '<p>see <a href="https://meet.test/abc">the call</a> and <a href="https://example.org">a page</a>, or plain words</p>'
  }

  it.each([
    ['a plain text', null, 'https://meet.test/abc', 'https://example.org'],
    ['a formatted message', WEB.formatted, 'the call', 'a page']
  ])(
    'leaves a web link of %s as it was, never composing',
    (_case, html, openedElsewhere, followed) => {
      const onCompose = jest.fn()
      const onWebLinkClick = jest.fn((href: string) => href.includes('meet'))
      render(
        <RichText
          html={html}
          text={WEB.plain}
          email={emailProp(onCompose)}
          onWebLinkClick={onWebLinkClick}
        />
      )
      const meet = screen.getByRole('link', { name: openedElsewhere })
      const onMeet = createEvent.click(meet)
      fireEvent(meet, onMeet)
      expect(onMeet.defaultPrevented).toBe(true)
      const page = screen.getByRole('link', { name: followed })
      const onPage = createEvent.click(page)
      fireEvent(page, onPage)
      expect(onPage.defaultPrevented).toBe(false)
      expect(page.getAttribute('target')).toBe('_blank')

      expect(onWebLinkClick.mock.calls).toEqual([
        ['https://meet.test/abc'],
        ['https://example.org']
      ])
      expect(onCompose).not.toHaveBeenCalled()
    }
  )

  it.each([
    ['a plain text', null, 'https://example.org'],
    ['a formatted message', WEB.formatted, 'a page']
  ])(
    'opens no e-mail menu on a right click on a web link or the text of %s',
    (_case, html, name) => {
      const onCompose = jest.fn()
      render(
        <RichText html={html} text={WEB.plain} email={emailProp(onCompose)} />
      )
      const words = screen.getByText(/plain words/)
      for (const target of [screen.getByRole('link', { name }), words]) {
        const menu = createEvent.contextMenu(target)
        fireEvent(target, menu)
        expect(menu.defaultPrevented).toBe(false)
      }
      const click = createEvent.click(words)
      fireEvent(words, click)
      expect(click.defaultPrevented).toBe(false)

      expect(screen.queryByRole('menu')).toBeNull()
      expect(onCompose).not.toHaveBeenCalled()
    }
  )

  it('writes to the address of a mailto: link of the sender, without its subject', () => {
    const onCompose = jest.fn()
    render(
      <RichText
        html='<p><a href="mailto:bob@x.com?subject=Hi">Bob</a></p>'
        text="Bob"
        email={emailProp(onCompose)}
      />
    )
    const link = screen.getByRole('link', { name: 'Bob' })
    const click = createEvent.click(link)
    fireEvent(link, click)

    expect(click.defaultPrevented).toBe(true)
    expect(onCompose.mock.calls).toEqual([['bob@x.com']])
  })

  it.each([
    ['a broken escape', 'mailto:%E0'],
    ['no address', 'mailto:?subject=x']
  ])('leaves a mailto: link with %s to the browser', (_case, href) => {
    const onCompose = jest.fn()
    render(
      <RichText
        html={`<p><a href="${href}">Write</a></p>`}
        text="Write"
        email={emailProp(onCompose)}
      />
    )
    const link = screen.getByRole('link', { name: 'Write' })
    const click = createEvent.click(link)
    fireEvent(link, click)
    expect(click.defaultPrevented).toBe(false)
    const menu = createEvent.contextMenu(link)
    fireEvent(link, menu)
    expect(menu.defaultPrevented).toBe(false)

    expect(screen.queryByRole('menu')).toBeNull()
    expect(onCompose).not.toHaveBeenCalled()
  })

  it('closes the menu on « Open in Mail » when the caller tracks nothing', async () => {
    const onCompose = jest.fn()
    render(
      <RichText
        html={null}
        text="bob@linagora.com"
        email={emailProp(onCompose)}
      />
    )
    fireEvent.contextMenu(
      screen.getByRole('link', { name: 'bob@linagora.com' })
    )

    expect(() => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Open in Mail' }))
    }).not.toThrow()
    await waitFor(() => {
      expect(screen.queryByRole('menuitem')).toBeNull()
    })
    expect(onCompose).not.toHaveBeenCalled()
  })

  it('leaves the address of a plain text as text without the email prop', () => {
    render(<RichText html={null} text="write to bob@linagora.com." />)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText('write to bob@linagora.com.')).toBeTruthy()
  })

  it('keeps a mailto: link of a formatted message an ordinary link without the email prop', () => {
    render(
      <RichText html={FORMATTED} text="write to bob@linagora.com or Ann" />
    )
    const link = screen.getByRole('link', { name: 'Ann' })
    expect(link.getAttribute('href')).toBe('mailto:ann@twake.test')
    const click = createEvent.click(link)
    fireEvent(link, click)
    expect(click.defaultPrevented).toBe(false)
    fireEvent.contextMenu(link)
    expect(screen.queryByRole('menu')).toBeNull()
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

describe('RichText code blocks', () => {
  const expandCode = {
    buttonLabel: 'Expand the code block',
    title: 'Code block',
    closeLabel: 'Close',
    copyLabel: 'Copy the code',
    copiedLabel: 'Code copied'
  }
  const CODE = 'def f():\n    return 1'
  const view = (
    props: Partial<Parameters<typeof RichText>[0]>
  ): ReactElement => (
    <ThemeProvider theme={createTheme({ cssVariables: true })}>
      <RichText
        html={'<p>see</p><pre><code>def f():\n    return 1</code></pre>'}
        text="see def f(): return 1"
        {...props}
      />
    </ThemeProvider>
  )

  // The window of the code, opened as the reader does: pointer on the
  // block, then its button
  const openCode = (
    extra: Partial<
      NonNullable<Parameters<typeof RichText>[0]['expandCode']>
    > = {}
  ): HTMLElement => {
    const { container } = render(
      view({ expandCode: { ...expandCode, ...extra } })
    )
    const pre = container.querySelector('pre')
    if (!pre) throw new Error('no code block')
    fireEvent.mouseOver(pre)
    fireEvent.click(
      screen.getByRole('button', { name: 'Expand the code block' })
    )
    return screen.getByTestId('code-expand-dialog')
  }
  const codeOf = (dialog: HTMLElement): HTMLElement => {
    const pre = dialog.querySelector('pre')
    if (!pre) throw new Error('no code in the window')
    return pre
  }

  afterEach(() => {
    window.getSelection()?.removeAllRanges()
    jest.useRealTimers()
    // Unmounted first: the overlay holds the portal of the dialog
    cleanup()
    for (const frame of document.querySelectorAll('iframe')) frame.remove()
  })

  it('opens a code block in a windowed full screen from the button on it', () => {
    const { container } = render(view({ expandCode }))
    const pre = container.querySelector('pre')
    if (!pre) throw new Error('no code block')
    expect(screen.queryByTestId('code-expand')).toBeNull()
    fireEvent.mouseOver(pre)
    fireEvent.click(
      screen.getByRole('button', { name: 'Expand the code block' })
    )
    const dialog = screen.getByTestId('code-expand-dialog')
    expect(dialog.querySelector('pre')?.textContent).toBe(
      'def f():\n    return 1'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByTestId('code-expand-dialog')).toBeNull()
  })

  it('keeps the button while the pointer is on it, hides it off the block', () => {
    const { container } = render(view({ expandCode }))
    const pre = container.querySelector('pre')
    if (!pre) throw new Error('no code block')
    fireEvent.mouseOver(pre)
    fireEvent.mouseOver(screen.getByTestId('code-expand'))
    expect(screen.getByTestId('code-expand')).toBeDefined()
    fireEvent.mouseOver(container.querySelector('p') as Element)
    expect(screen.queryByTestId('code-expand')).toBeNull()
  })

  it('wraps the long lines of the window instead of scrolling sideways', () => {
    const style = getComputedStyle(codeOf(openCode()))
    expect(style.whiteSpace).toBe('pre-wrap')
    expect(style.overflowWrap).toBe('anywhere')
  })

  it('lets the keyboard reach the code of the window, to scroll it', () => {
    expect(codeOf(openCode()).getAttribute('tabindex')).toBe('0')
  })

  it.each([
    ['Cmd+A', { metaKey: true }],
    ['Ctrl+A', { ctrlKey: true }],
    // Caps Lock on: the key reads « A »
    ['Ctrl+A with Caps Lock', { ctrlKey: true, key: 'A' }]
  ])(
    'selects the code alone on %s in the window, not the page',
    (_, modifier) => {
      const dialog = openCode()
      const close = screen.getByRole('button', { name: 'Close' })
      const keydown = createEvent.keyDown(close, {
        key: 'a',
        code: 'KeyA',
        ...modifier
      })
      fireEvent(close, keydown)
      expect(keydown.defaultPrevented).toBe(true)
      const selection = window.getSelection()
      expect(selection?.toString()).toBe(CODE)
      // The code of the window, not the same text in the message behind it
      expect(codeOf(dialog).contains(selection?.anchorNode ?? null)).toBe(true)
    }
  )

  it('leaves the other keys to the browser, Cmd+C included', () => {
    openCode()
    const close = screen.getByRole('button', { name: 'Close' })
    for (const init of [
      { key: 'c', code: 'KeyC', metaKey: true },
      { key: 'a', code: 'KeyA' }
    ]) {
      const keydown = createEvent.keyDown(close, init)
      fireEvent(close, keydown)
      expect(keydown.defaultPrevented).toBe(false)
    }
  })

  it('copies the code from the window, then says it is copied for 2 s', async () => {
    jest.useFakeTimers()
    const writeText = jest.fn(() => Promise.resolve())
    Object.assign(navigator, { clipboard: { writeText } })
    const onCopyRefused = jest.fn()
    openCode({ onCopyRefused })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy the code' }))
      await Promise.resolve()
    })
    expect(writeText).toHaveBeenCalledWith(CODE)
    // A copy that went through tells nothing more
    expect(onCopyRefused).not.toHaveBeenCalled()
    expect(screen.getByTestId('code-expand-copy')).toBe(
      screen.getByRole('button', { name: 'Code copied' })
    )
    act(() => {
      jest.advanceTimersByTime(1900)
    })
    expect(screen.getByRole('button', { name: 'Code copied' })).toBeDefined()
    act(() => {
      jest.advanceTimersByTime(100)
    })
    expect(screen.getByRole('button', { name: 'Copy the code' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Code copied' })).toBeNull()
  })

  it('keeps its name and reports the refusal when the browser refuses the copy', async () => {
    const writeText = jest.fn(() => Promise.reject(new Error('refused')))
    Object.assign(navigator, { clipboard: { writeText } })
    const onCopyRefused = jest.fn()
    openCode({ onCopyRefused })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy the code' }))
      await Promise.resolve()
    })
    expect(writeText).toHaveBeenCalledWith(CODE)
    expect(screen.getByTestId('code-expand-copy')).toBe(
      screen.getByRole('button', { name: 'Copy the code' })
    )
    expect(screen.queryByRole('button', { name: 'Code copied' })).toBeNull()
    // The app tells the reader the copy failed (a toast)
    expect(onCopyRefused).toHaveBeenCalledTimes(1)
  })

  // Inside Twake Space every dialog renders on the overlay page of Space,
  // another document than the frame of Chat (D111): the overlay stands
  // here as a same-origin iframe, its body given to the dialogs by the
  // theme options of twake-mui
  const openCodeOnOverlay = (): { dialog: HTMLElement; overlay: Window } => {
    const frame = document.createElement('iframe')
    document.body.appendChild(frame)
    const overlay = frame.contentWindow
    const body = frame.contentDocument?.body
    if (!overlay || !body) throw new Error('no overlay document')
    const theme = createTheme({
      cssVariables: true,
      ...overlayThemeOptions({
        getStatus: () => 'connected',
        getBody: () => body,
        subscribe: () => () => undefined
      })
    })
    const { container } = render(
      <ThemeProvider theme={theme}>
        <RichText
          html={'<p>see</p><pre><code>def f():\n    return 1</code></pre>'}
          text="see def f(): return 1"
          expandCode={expandCode}
        />
      </ThemeProvider>
    )
    const pre = container.querySelector('pre')
    if (!pre) throw new Error('no code block')
    fireEvent.mouseOver(pre)
    fireEvent.click(
      screen.getByRole('button', { name: 'Expand the code block' })
    )
    return { dialog: within(body).getByTestId('code-expand-dialog'), overlay }
  }

  it('selects the code alone on Cmd+A in the window drawn on the overlay of Twake Space', () => {
    const { dialog, overlay } = openCodeOnOverlay()
    const close = within(dialog).getByRole('button', { name: 'Close' })
    const keydown = createEvent.keyDown(close, {
      key: 'a',
      code: 'KeyA',
      metaKey: true
    })
    fireEvent(close, keydown)
    expect(keydown.defaultPrevented).toBe(true)
    // The selection of the overlay, where the reader sees the code
    const selection = overlay.getSelection()
    expect(selection?.toString()).toBe(CODE)
    expect(codeOf(dialog).contains(selection?.anchorNode ?? null)).toBe(true)
  })

  it('copies the code with the clipboard of the overlay of Twake Space', async () => {
    // The frame of Chat may not write the clipboard there: only the
    // window the reader clicked in may
    const refused = jest.fn(() => Promise.reject(new Error('not focused')))
    Object.assign(navigator, { clipboard: { writeText: refused } })
    const { dialog, overlay } = openCodeOnOverlay()
    const writeText = jest.fn(() => Promise.resolve())
    Object.assign(overlay.navigator, { clipboard: { writeText } })
    await act(async () => {
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Copy the code' })
      )
      await Promise.resolve()
    })
    expect(refused).not.toHaveBeenCalled()
    expect(writeText).toHaveBeenCalledWith(CODE)
    expect(within(dialog).getByTestId('code-expand-copy')).toBe(
      within(dialog).getByRole('button', { name: 'Code copied' })
    )
  })

  it('draws no button without the expandCode prop', () => {
    const { container } = render(view({}))
    const pre = container.querySelector('pre')
    if (!pre) throw new Error('no code block')
    fireEvent.mouseOver(pre)
    expect(screen.queryByTestId('code-expand')).toBeNull()
  })
})

describe('RichText table window', () => {
  // Clément, 2026-12-03: a table that must be scrolled cannot be understood;
  // every table opens in a window as the code block does, and nothing else
  const expandTable = {
    buttonLabel: 'Expand the table',
    title: 'Table',
    closeLabel: 'Close'
  }
  const FIRST =
    '<table><caption>Servers</caption><thead><tr><th>Name</th><th>State</th></tr></thead><tbody><tr><td><b>dev</b></td><td>up</td></tr></tbody></table>'
  const SECOND =
    '<table><thead><tr><th>Month</th><th>Total</th></tr></thead><tbody><tr><td>May</td><td>12</td></tr></tbody></table>'
  const view = (
    props: Partial<Parameters<typeof RichText>[0]> = {}
  ): ReactElement => (
    <ThemeProvider theme={createTheme({ cssVariables: true })}>
      <RichText
        html={`<p>see</p>${FIRST}<p>and</p>${SECOND}`}
        text="see"
        expandTable={expandTable}
        {...props}
      />
    </ThemeProvider>
  )
  const buttons = (): HTMLElement[] =>
    screen.getAllByRole('button', { name: 'Expand the table' })
  const buttonAt = (index: number): HTMLElement => {
    const button = buttons()[index]
    if (!button) throw new Error(`no table button ${String(index)}`)
    return button
  }
  const openFirst = (
    props: Partial<Parameters<typeof RichText>[0]> = {}
  ): HTMLElement => {
    render(view(props))
    fireEvent.click(buttonAt(0))
    return screen.getByTestId('table-expand-dialog')
  }

  afterEach(() => {
    cleanup()
  })

  it('gives every table of a message a button named for screen readers', () => {
    render(view())
    expect(buttons()).toHaveLength(2)
    expect(screen.getAllByTestId('table-expand')).toHaveLength(2)
  })

  it('draws no button for a message without a table', () => {
    render(view({ html: '<p>just words</p>', text: 'just words' }))
    expect(screen.queryByTestId('table-expand')).toBeNull()
  })

  it('draws no button without the expandTable prop', () => {
    render(view({ expandTable: undefined }))
    expect(screen.queryByTestId('table-expand')).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Expand the table' })
    ).toBeNull()
  })

  it('is a real button the Tab key reaches, which Enter and Space activate', () => {
    render(view())
    for (const button of buttons()) {
      expect(button.tagName).toBe('BUTTON')
      expect(button.tabIndex).toBeGreaterThanOrEqual(0)
      expect((button as HTMLButtonElement).disabled).toBe(false)
    }
  })

  it('opens the table in a window with its role, headers, caption and marks', () => {
    const dialog = openFirst()
    const table = within(within(dialog).getByRole('table'))
    expect(
      table.getAllByRole('columnheader').map(cell => cell.textContent)
    ).toEqual(['Name', 'State'])
    expect(table.getAllByRole('cell').map(cell => cell.textContent)).toEqual([
      'dev',
      'up'
    ])
    expect(dialog.querySelector('caption')?.textContent).toBe('Servers')
    expect(dialog.querySelector('b')?.textContent).toBe('dev')
    expect(within(dialog).getByText('Table')).toBeDefined()
  })

  it('opens the table of its own button when a message holds two', () => {
    render(view())
    fireEvent.click(buttonAt(1))
    const dialog = screen.getByTestId('table-expand-dialog')
    expect(
      within(dialog)
        .getAllByRole('columnheader')
        .map(cell => cell.textContent)
    ).toEqual(['Month', 'Total'])
    expect(within(dialog).getAllByRole('table')).toHaveLength(1)
  })

  it('keeps a table too wide for the screen unshrunk and lets the keyboard scroll it', () => {
    const dialog = openFirst()
    const table = within(dialog).getByRole('table')
    const area = table.closest('[tabindex="0"]')
    if (!area) throw new Error('no keyboard scroll area in the window')
    expect(dialog.contains(area)).toBe(true)
    const style = getComputedStyle(area)
    expect(['auto', 'scroll']).toContain(style.overflowX)
    expect(['auto', 'scroll']).toContain(style.overflowY)
  })

  // Found by the visual audit: a local rule of the window with the same key
  // as a shared one replaced it, the cells lost their padding and the header
  // its alignment. Read from the same cell in the message and in the window.
  it('keeps the padding, alignment and header weight of the message in the cells of the window', () => {
    render(view())
    const styled = (
      root: ParentNode,
      selector: string
    ): CSSStyleDeclaration => {
      const cell = root.querySelector(selector)
      if (!cell) throw new Error(`no ${selector}`)
      return getComputedStyle(cell)
    }
    const props = [
      'paddingTop',
      'paddingRight',
      'paddingBottom',
      'paddingLeft',
      'textAlign',
      'verticalAlign',
      'fontWeight'
    ] as const
    const inMessage = Object.fromEntries(
      ['th', 'td'].map(tag => {
        const style = styled(document.body, `[data-table-scroll] ${tag}`)
        return [tag, props.map(prop => style[prop])]
      })
    )
    // The message must give the cells something to keep
    expect(inMessage.td?.[0]).not.toBe('')
    fireEvent.click(buttonAt(0))
    const dialog = screen.getByTestId('table-expand-dialog')
    for (const tag of ['th', 'td'])
      expect({ [tag]: props.map(prop => styled(dialog, tag)[prop]) }).toEqual({
        [tag]: inMessage[tag]
      })
  })

  it('has no Copy button in the window of a table', () => {
    const dialog = openFirst()
    expect(within(dialog).queryByRole('button', { name: /copy/i })).toBeNull()
    expect(within(dialog).queryByTestId('code-expand-copy')).toBeNull()
    expect(within(dialog).getAllByRole('button')).toHaveLength(1)
  })

  it('closes from its button, Escape and a click outside, the focus back on the button', async () => {
    render(view())
    const button = buttonAt(0)
    const closes: [string, () => void][] = [
      [
        'its button',
        () => fireEvent.click(screen.getByTestId('table-expand-close'))
      ],
      [
        'Escape',
        () =>
          fireEvent.keyDown(screen.getByTestId('table-expand-dialog'), {
            key: 'Escape'
          })
      ],
      [
        'a click outside',
        () => {
          const backdrop = document.querySelector('.MuiBackdrop-root')
          if (!backdrop) throw new Error('no backdrop')
          fireEvent.click(backdrop)
        }
      ]
    ]
    for (const [, close] of closes) {
      button.focus()
      fireEvent.click(button)
      expect(screen.getByTestId('table-expand-dialog')).toBeDefined()
      close()
      await waitFor(() => {
        expect(screen.queryByTestId('table-expand-dialog')).toBeNull()
      })
      expect(document.activeElement).toBe(button)
    }
  })

  it('names the close button with the given label', () => {
    openFirst()
    expect(
      screen.getByTestId('table-expand-close').getAttribute('aria-label')
    ).toBe('Close')
  })

  it('behaves in the window as in the message for a person, a room and a web link', () => {
    const onUserLinkClick = jest.fn()
    const onRoomLinkClick = jest.fn()
    const onWebLinkClick = jest.fn(() => true)
    const dialog = openFirst({
      html: '<table><tbody><tr><td><a href="https://matrix.to/#/@bob:x.org">Bob</a> <a href="https://matrix.to/#/!room:x.org">Room</a> <a href="https://x.org/page">Web</a></td></tr></tbody></table>',
      parseLink: href =>
        href.includes('@bob')
          ? { kind: 'user', userId: '@bob:x.org' }
          : href.includes('!room')
            ? {
                kind: 'room',
                roomId: '!room:x.org',
                eventId: null,
                via: []
              }
            : null,
      onUserLinkClick,
      onRoomLinkClick,
      onWebLinkClick
    })
    fireEvent.click(within(dialog).getByText('Bob'))
    expect(onUserLinkClick).toHaveBeenCalledWith('@bob:x.org')
    fireEvent.click(within(dialog).getByText('Room'))
    expect(onRoomLinkClick).toHaveBeenCalled()
    fireEvent.click(within(dialog).getByText('Web'))
    expect(onWebLinkClick).toHaveBeenCalledWith('https://x.org/page')
  })

  it('keeps a spoiler of the table hidden in the window until it is clicked', () => {
    const dialog = openFirst({
      html: '<table><tbody><tr><td><span data-mx-spoiler>secret</span></td></tr></tbody></table>'
    })
    const spoiler = dialog.querySelector<HTMLElement>('[data-mx-spoiler]')
    if (!spoiler) throw new Error('no spoiler')
    expect(spoiler.hasAttribute('data-revealed')).toBe(false)
    fireEvent.click(spoiler)
    expect(spoiler.hasAttribute('data-revealed')).toBe(true)
  })

  it('renders a formatted message without a table once, expandTable given or not', () => {
    const commits = (
      props: Partial<Parameters<typeof RichText>[0]>
    ): number => {
      let count = 0
      const { unmount } = render(
        <Profiler
          id="message"
          onRender={() => {
            count += 1
          }}
        >
          {view({
            html: '<p>just <b>words</b></p>',
            text: 'just words',
            ...props
          })}
        </Profiler>
      )
      unmount()
      return count
    }
    const without = commits({ expandTable: undefined })
    expect(without).toBeGreaterThan(0)
    expect(commits({})).toBe(without)
  })

  it('opens a table nested in a cell with both tables and no button but Close, and the message keeps its buttons', async () => {
    const INNER = '<table><tbody><tr><td>deep</td></tr></tbody></table>'
    render(
      view({
        html: `<table><tbody><tr><td>top</td><td>${INNER}</td></tr></tbody></table>`,
        text: 'top'
      })
    )
    expect(buttons()).toHaveLength(2)
    // the button after the outer table is the last one in the page
    fireEvent.click(buttonAt(1))
    const dialog = screen.getByTestId('table-expand-dialog')
    expect(within(dialog).getAllByRole('table')).toHaveLength(2)
    expect(within(dialog).getByText('top')).toBeDefined()
    expect(within(dialog).getByText('deep')).toBeDefined()
    expect(within(dialog).getAllByRole('button')).toHaveLength(1)
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeDefined()
    fireEvent.click(screen.getByTestId('table-expand-close'))
    await waitFor(() => {
      expect(screen.queryByTestId('table-expand-dialog')).toBeNull()
    })
    expect(buttons()).toHaveLength(2)
  })

  it('shows in the window only what sanitizeMessageHtml lets through', () => {
    const dialog = openFirst({
      html: '<table><tbody><tr><td>ok<img src="x" onerror="alert(1)"><script>alert(2)</script><a href="javascript:alert(3)" onclick="alert(4)">go</a><iframe src="https://evil.test"></iframe></td></tr></tbody></table>'
    })
    expect(dialog.textContent).toContain('ok')
    expect(dialog.querySelector('script, iframe, img')).toBeNull()
    expect(dialog.innerHTML).not.toMatch(/onerror|onclick|javascript:/i)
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

// Clément, 2026-11-09: a mention in a bubble is a pill, as in Discord,
// apart from the other links
describe('RichText mention pills', () => {
  // Stands for the parser of the app: matrix.to, ids decoded
  const parseLink: NonNullable<Parameters<typeof RichText>[0]['parseLink']> = (
    href: string
  ) => {
    const match = /^https:\/\/matrix\.to\/#\/([^/?]+)(?:\/([^?]+))?/.exec(href)
    if (!match) return null
    const id = decodeURIComponent(match[1] ?? '')
    if (id.startsWith('@')) return { kind: 'user', userId: id }
    const event = match[2]
    return {
      kind: 'room',
      roomId: id,
      eventId: event === undefined ? null : decodeURIComponent(event),
      via: []
    }
  }
  const pills = (): string[] =>
    screen
      .getAllByRole('link')
      .filter(link => link.hasAttribute('data-mention'))
      .map(link => link.textContent)

  it('draws a link to a person or a room as a pill, which still opens here', () => {
    const onUserLinkClick = jest.fn()
    const onRoomLinkClick = jest.fn()
    render(
      <RichText
        html={
          'Hi <a href="https://matrix.to/#/%40bob%3Ax">bob</a>, see <a href="https://matrix.to/#/%23general%3Ax">#general</a>'
        }
        text="Hi bob, see #general"
        parseLink={parseLink}
        onUserLinkClick={onUserLinkClick}
        onRoomLinkClick={onRoomLinkClick}
      />
    )
    const person = screen.getByRole('link', { name: 'bob' })
    const onPerson = createEvent.click(person)
    fireEvent(person, onPerson)
    expect(onPerson.defaultPrevented).toBe(true)
    expect(onUserLinkClick).toHaveBeenCalledWith('@bob:x')

    fireEvent.click(screen.getByRole('link', { name: '#general' }))
    expect(onRoomLinkClick).toHaveBeenCalledWith('#general:x', null, [])
    expect(pills()).toEqual(['bob', '#general'])
  })

  it('leaves a pasted matrix.to address, a link to a message and a web link as links', () => {
    render(
      <RichText
        html={
          '<a href="https://matrix.to/#/@ann:x">https://matrix.to/#/@ann:x</a> ' +
          '<a href="https://matrix.to/#/!r:x/$e">this message</a> ' +
          '<a href="https://example.org">example</a> ' +
          '<a href="https://matrix.to/#/@bob:x">bob</a>'
        }
        text=""
        parseLink={parseLink}
      />
    )
    expect(pills()).toEqual(['bob'])
  })

  it('leaves a matrix.to address pasted in a plain text as a link', () => {
    render(
      <RichText
        html={null}
        text="ask https://matrix.to/#/@ann:x"
        parseLink={parseLink}
      />
    )
    expect(screen.getByRole('link').hasAttribute('data-mention')).toBe(false)
  })

  it('keeps « @room » as the pill of everyone beside a person', () => {
    const { container } = render(
      <RichText
        html={'@room and <a href="https://matrix.to/#/@bob:x">bob</a>'}
        text="@room and bob"
        parseLink={parseLink}
        everyone
      />
    )
    expect(
      [...container.querySelectorAll('[data-mention-room]')].map(
        pill => pill.textContent
      )
    ).toEqual(['@room'])
    expect(pills()).toEqual(['bob'])
  })

  it('renders a Matrix user id of a plain text as a link', () => {
    render(<RichText html={null} text="ping @work:twake.app" />)
    expect(
      screen.getByRole('link', { name: '@work:twake.app' }).getAttribute('href')
    ).toBe('https://matrix.to/#/@work:twake.app')
  })
})

// The menu of a right click on a phone number or an e-mail address is just
// there, as a context menu: no motion (D633).
describe('RichText, the menus of a right click', () => {
  const motionOf = (item: HTMLElement): number =>
    longestFadeOrMove(withAncestors(item))

  beforeEach(() => {
    // jsdom lays nothing out: a menu as tall as a real one
    jest
      .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
      .mockReturnValue(300)
  })
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('opens the menu of a phone number at once', () => {
    render(
      <RichText
        html={null}
        text="Call +33 1 23 45 67 89 now"
        phone={{
          callLabel: n => `Call ${n}`,
          copyLabel: 'Copy',
          onAction: jest.fn()
        }}
      />
    )

    fireEvent.contextMenu(
      screen.getByRole('link', { name: '+33 1 23 45 67 89' })
    )

    expect(motionOf(screen.getByRole('menuitem', { name: 'Copy' }))).toBe(0)
  })

  it('opens the menu of an e-mail address at once', () => {
    render(
      <RichText
        html={null}
        text="write to bob@linagora.com"
        email={{
          composeLabel: 'Compose an e-mail',
          openInMailLabel: 'Open in Mail',
          mailHref: address => `https://mail.test/?to=${address}`,
          onCompose: jest.fn()
        }}
      />
    )

    fireEvent.contextMenu(
      screen.getByRole('link', { name: 'bob@linagora.com' })
    )

    expect(
      motionOf(screen.getByRole('menuitem', { name: 'Compose an e-mail' }))
    ).toBe(0)
  })
})
