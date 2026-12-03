/** @jest-environment jsdom */
// Clément, 2026-12-02: a message with « @room » pings the reader, yet
// « @room » did not stand out. It is drawn in orange, as a mention of the
// reader (D823), in plain and in formatted text; it is clickable as the other
// mentions; and the pill of a person shows « @ » before the name.
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { RichText, type RichTextProps } from './RichText'

const ME = '@me:twake.app'

const parseLink: NonNullable<RichTextProps['parseLink']> = href => {
  const match = /^https:\/\/matrix\.to\/#\/([^/?]+)/.exec(href)
  const id = decodeURIComponent(match?.[1] ?? '')
  if (id.startsWith('@')) return { kind: 'user', userId: id }
  if (id.startsWith('#')) {
    return { kind: 'room', roomId: id, eventId: null, via: [] }
  }
  return null
}

const link = (id: string, text: string): string =>
  `<a href="https://matrix.to/#/${encodeURIComponent(id)}">${text}</a>`

/** The same words, once as plain text and once as formatted text. */
const both: [string, (text: string, props?: Partial<RichTextProps>) => void][] =
  [
    [
      'plain text',
      (text, props) => {
        renderWithTheme(<RichText html={null} text={text} {...props} />)
      }
    ],
    [
      'formatted text',
      (text, props) => {
        renderWithTheme(<RichText html={text} text={text} {...props} />)
      }
    ]
  ]

const pills = (): string[] =>
  [...document.querySelectorAll('[data-mention-room]')].map(
    pill => pill.textContent
  )

/** The hue of a CSS colour (#rgb, #rrggbb or rgb()), in degrees. */
function hueOf(colour: string): number {
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(colour)?.[1]
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(colour)
  let channels: number[]
  if (hex) {
    const full =
      hex.length === 3
        ? hex
            .split('')
            .map(c => c + c)
            .join('')
        : hex
    channels = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16))
  } else if (rgb) {
    channels = [rgb[1], rgb[2], rgb[3]].map(Number)
  } else {
    throw new Error(`not a colour this spec reads: « ${colour} »`)
  }
  const [r, g, b] = channels.map(c => c / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  if (max === min) return NaN
  const d = max - min
  const h =
    max === r
      ? ((g - b) / d) % 6
      : max === g
        ? (b - r) / d + 2
        : (r - g) / d + 4
  return (h * 60 + 360) % 360
}

describe.each(both)('RichText, « @room » in %s', (_name, draw) => {
  it('is drawn in orange, as a mention of the reader', () => {
    draw('hey @room, look', { everyone: true })

    const pill = document.querySelector('[data-mention-room]')
    expect(pill).not.toBeNull()
    const hue = hueOf(getComputedStyle(pill ?? document.body).color)
    expect(hue).toBeGreaterThanOrEqual(15)
    expect(hue).toBeLessThanOrEqual(60)
  })

  it.each([
    ['at the start', '@room hi', ['@room']],
    ['after a space', 'hi @room', ['@room']],
    ['between brackets', 'hi (@room)', ['@room']],
    ['after an emoji', 'hi 🎉@room', ['@room']],
    ['after a colon', '**hey**:@room', ['@room']],
    ['after a comma', 'hi,@room', ['@room']],
    ['before a full stop', 'ping @room.', ['@room']],
    ['in capitals', 'hi @Room', ['@Room']],
    ['twice', '@room and @room', ['@room', '@room']]
  ])('is a pill %s, where the push rules see it', (_where, text, expected) => {
    draw(text, { everyone: true })

    expect(pills()).toEqual(expected)
  })

  it.each([
    ['an address', 'write to foo@room.com'],
    ['the start of a word', 'my @roommate'],
    ['the end of a word', 'foo@room'],
    ['digits before it', '42@room']
  ])('is no pill inside %s', (_where, text) => {
    draw(text, { everyone: true })

    expect(pills()).toEqual([])
  })

  it('is no pill when the message does not name everyone', () => {
    draw('hi @room')

    expect(pills()).toEqual([])
  })

  it('keeps the words as they are', () => {
    draw('hi (@room)!', { everyone: true })

    expect(document.body.textContent).toBe('hi (@room)!')
  })

  it('is a button that opens the room when a handler is given', () => {
    const onEveryoneClick = jest.fn()
    draw('hi @room', { everyone: true, onEveryoneClick })

    const button = screen.getByRole('button', { name: '@room' })
    expect(button.tagName).toBe('BUTTON')
    expect(button.getAttribute('type')).toBe('button')
    expect(button.hasAttribute('data-mention-room')).toBe(true)
    fireEvent.click(button)
    expect(onEveryoneClick).toHaveBeenCalledTimes(1)
  })

  it('takes the keyboard focus as a button', () => {
    draw('hi @room', { everyone: true, onEveryoneClick: jest.fn() })

    const button = screen.getByRole('button', { name: '@room' })
    button.focus()

    expect(document.activeElement).toBe(button)
  })

  it('is a plain span, no button, without a handler', () => {
    draw('hi @room', { everyone: true })

    expect(screen.queryByRole('button')).toBeNull()
    expect(document.querySelector('[data-mention-room]')?.tagName).toBe('SPAN')
  })
})

describe('RichText, « @room » where it is no mention', () => {
  it('is no pill in a link, nor in code', () => {
    renderWithTheme(
      <RichText
        html={
          '<a href="https://x.org">@room</a> <code>@room</code> <pre>@room</pre> @room'
        }
        text="@room @room @room @room"
        everyone
      />
    )

    expect(pills()).toEqual(['@room'])
  })
})

describe('RichText, « @ » before the name of a person', () => {
  const render = (
    html: string,
    props: Partial<RichTextProps> = {}
  ): HTMLElement[] => {
    renderWithTheme(
      <RichText html={html} text="" parseLink={parseLink} {...props} />
    )
    return [...document.querySelectorAll<HTMLElement>('[data-mention]')]
  }

  it('is asked of the pill of a person, by its attribute', () => {
    const [pill] = render(`Hi ${link('@bob:x', 'Bob')}`)

    expect(pill?.getAttribute('data-mention')).toBe('@')
  })

  it('is asked of the reader themself too', () => {
    const [pill] = render(link(ME, 'Me'), { ownUserId: ME })

    expect(pill?.getAttribute('data-mention')).toBe('@')
  })

  it('is asked of the name the reader gave', () => {
    const [pill] = render(link('@bob:x', 'Bob'), {
      personName: () => 'Bobby'
    })

    expect(pill?.textContent).toBe('Bobby')
    expect(pill?.getAttribute('data-mention')).toBe('@')
  })

  it('is not doubled when the text already starts with « @ »', () => {
    const [pill] = render(link('@bob:x', '@bob'))

    expect(pill?.getAttribute('data-mention')).toBe('')
  })

  it('is not doubled when the name the reader gave starts with « @ »', () => {
    const [pill] = render(link('@bob:x', 'Bob'), {
      personName: () => '@Bobby'
    })

    expect(pill?.getAttribute('data-mention')).toBe('')
  })

  it('is never asked of a room', () => {
    const [pill] = render(link('#general:x', '#general'))

    expect(pill?.getAttribute('data-mention')).toBe('')
  })

  it('leaves the text, so what is copied, as it was', () => {
    render(`Hi ${link('@bob:x', 'Bob')}!`)

    expect(document.body.textContent).toBe('Hi Bob!')
  })

  it('is not asked of « @room », which has no name to put it before', () => {
    renderWithTheme(<RichText html="@room" text="@room" everyone />)

    expect(document.querySelector('[data-mention-room]')).not.toBeNull()
    expect(document.querySelector('[data-mention="@"]')).toBeNull()
  })
})
