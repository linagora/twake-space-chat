/** @jest-environment jsdom */
// One call is one bubble of the conversation, drawn as a message line
// (Clément, 2026-11-13): a camera or a phone, a title, a status under it,
// the time at the right. `ds/CallLine` takes its words from its caller (the
// words and the duration are those of the language, formatted in `ui/`):
//   <CallLine isOwn isVideo title status tone time />
// `tone`: 'error' (Missed, Canceled: red) or 'success' (a duration: green).
// Every status line has an arrow, whatever the tone: outgoing when the call
// is the user's own, incoming otherwise (design of Clément, 2026-11-13).
// Test ids: `call-line` (with `data-own`), `call-line-status`,
// `call-line-icon-video` | `call-line-icon-audio`, `call-line-arrow` (with
// `data-direction`: 'out' | 'in').
import { screen } from '@testing-library/react'

import { Box } from '@linagora/twake-mui'

import { renderWithTheme } from '@/test/renderWithTheme'

import { CallLine, type CallLineProps } from './CallLine'
import { MessageBubble } from '../MessageBubble/MessageBubble'

const render = (props: Partial<CallLineProps> = {}): void => {
  renderWithTheme(
    <CallLine
      isOwn={false}
      direction="missed"
      isVideo={false}
      title="Incoming Call"
      status="Missed"
      tone="error"
      time="2:32 PM"
      {...props}
    />
  )
}

const color = (element: HTMLElement): string => getComputedStyle(element).color

describe('CallLine', () => {
  it.each([
    [false, false, 'Incoming Call', 'Missed', 'error', 'missed'],
    [false, true, 'Incoming Video Call', 'Missed', 'error', 'missed'],
    [true, false, 'Outgoing Call', 'Canceled', 'error', 'out'],
    [true, true, 'Outgoing Video Call', 'Canceled', 'error', 'out'],
    [false, true, 'Incoming Video Call', '16 min 48 sec', 'success', 'in'],
    [true, false, 'Outgoing Call', '56 sec', 'success', 'out']
  ] as const)(
    'own %s, video %s: shows « %s », « %s », the time, and is named by both',
    (isOwn, isVideo, title, status, tone, direction) => {
      render({ isOwn, isVideo, title, status, tone, direction })

      expect(screen.getByText(title)).toBeTruthy()
      expect(screen.getByTestId('call-line-status').textContent).toContain(
        status
      )
      expect(screen.getByText('2:32 PM')).toBeTruthy()
      expect(
        screen.getByRole('group', { name: `${title}, ${status}` })
      ).toBeTruthy()
      expect(screen.getByTestId('call-line').dataset.own).toBe(String(isOwn))
      const arrow = screen.getByTestId('call-line-arrow')
      expect(arrow.dataset.direction).toBe(direction)
      expect(screen.getByTestId('call-line-status').contains(arrow)).toBe(true)
      expect(
        screen.queryByTestId(
          isVideo ? 'call-line-icon-video' : 'call-line-icon-audio'
        )
      ).not.toBeNull()
      expect(
        screen.queryByTestId(
          isVideo ? 'call-line-icon-audio' : 'call-line-icon-video'
        )
      ).toBeNull()
    }
  )

  it('draws a missed call in another colour than a duration, both with an arrow', () => {
    const { unmount } = renderWithTheme(
      <CallLine
        isOwn={false}
        direction="missed"
        isVideo={false}
        title="Incoming Call"
        status="Missed"
        tone="error"
        time="1:00 PM"
      />
    )
    const red = color(screen.getByTestId('call-line-status'))
    expect(screen.queryByTestId('call-line-arrow')).not.toBeNull()
    unmount()

    render({ direction: 'in', status: '16 min 48 sec', tone: 'success' })
    const green = color(screen.getByTestId('call-line-status'))
    expect(green).not.toBe(red)
    expect(screen.queryByTestId('call-line-arrow')).not.toBeNull()
  })

  it('has no action: no button, no menu', () => {
    render()

    expect(screen.queryAllByRole('button')).toEqual([])
    expect(screen.queryByRole('menu')).toBeNull()
  })

  // Design of Clément (D682): the icon alone, no disc behind it
  describe('icon', () => {
    it.each([
      ['call-line-icon-audio', false],
      ['call-line-icon-video', true]
    ])(
      '%s has no disc or fill, and is in the primary colour',
      (id, isVideo) => {
        renderWithTheme(
          <>
            <Box data-testid="probe" sx={{ color: 'primary.main' }} />
            <CallLine
              isOwn={false}
              direction="in"
              isVideo={isVideo}
              title="Call"
              status="56 sec"
              tone="success"
              time="2:32 PM"
            />
          </>
        )
        const icon = screen.getByTestId(id)
        expect(color(icon)).toBe(color(screen.getByTestId('probe')))
        // Neither the icon nor any ancestor up to the bubble draws a disc
        for (
          let el: HTMLElement | null = icon;
          el && el !== screen.getByTestId('call-line');
          el = el.parentElement
        ) {
          const style = getComputedStyle(el)
          expect(style.borderRadius).not.toBe('50%')
          expect(['', 'transparent', 'rgba(0, 0, 0, 0)']).toContain(
            style.backgroundColor
          )
        }
      }
    )
  })

  // « call_missed » red, « call_received » green, « call_made » (red when
  // canceled, green when answered)
  describe('status arrow', () => {
    const arrowOf = (props: Partial<CallLineProps>): HTMLElement => {
      render(props)
      return screen.getByTestId('call-line-arrow')
    }
    const shape = (arrow: HTMLElement): string =>
      Array.from(arrow.querySelectorAll('path'))
        .map(p => p.getAttribute('d'))
        .join('|')

    it.each([
      ['missed', false, 'Missed', 'error'],
      ['in', false, '16 min', 'success'],
      ['out', true, 'Canceled', 'error'],
      ['out', true, '56 sec', 'success']
    ] as const)(
      'direction %s (own %s, « %s »): sets data-direction and takes the colour of the status',
      (direction, isOwn, status, tone) => {
        const arrow = arrowOf({ direction, isOwn, status, tone })

        expect(arrow.dataset.direction).toBe(direction)
        expect(color(arrow)).toBe(color(screen.getByTestId('call-line-status')))
      }
    )

    it('draws a different arrow for a missed, a received and a made call', () => {
      const shapes = (['missed', 'in', 'out'] as const).map(direction => {
        const { unmount } = renderWithTheme(
          <CallLine
            isOwn={direction === 'out'}
            direction={direction}
            isVideo={false}
            title="Call"
            status="x"
            tone="success"
            time="1:00 PM"
          />
        )
        const d = shape(screen.getByTestId('call-line-arrow'))
        unmount()
        return d
      })

      expect(shapes.every(d => d !== '')).toBe(true)
      expect(new Set(shapes).size).toBe(3)
    })
  })

  // Same rhythm as the bubbles of the messages around it (D682)
  describe('same layout as MessageBubble', () => {
    const SIDES = [
      'paddingTop',
      'paddingBottom',
      'paddingLeft',
      'paddingRight'
    ] as const

    const rowOf = (el: HTMLElement): HTMLElement => {
      const row = el.closest<HTMLElement>('[data-message]')
      if (!row) throw new Error('no message row')
      return row
    }

    const messageBubble = (
      isOwn: boolean,
      { isFirstOfGroup = false, isDense = false } = {}
    ): HTMLElement => {
      renderWithTheme(
        <MessageBubble
          isOwn={isOwn}
          author="Alice"
          content="hello"
          time="10:31"
          isFirstOfGroup={isFirstOfGroup}
          isLastOfGroup={false}
          isDense={isDense}
        />
      )
      return screen.getByTestId('message-bubble')
    }

    it.each([false, true])(
      'own %s: same radius and padding as the bubble of a message',
      isOwn => {
        const ref = getComputedStyle(messageBubble(isOwn))
        const expected = {
          radius: ref.borderRadius,
          ...Object.fromEntries(SIDES.map(k => [k, ref[k]]))
        }
        document.body.innerHTML = ''
        render({ isOwn, direction: isOwn ? 'out' : 'in' })
        const call = getComputedStyle(screen.getByTestId('call-line'))

        expect({
          radius: call.borderRadius,
          ...Object.fromEntries(SIDES.map(k => [k, call[k]]))
        }).toEqual(expected)
      }
    )

    // jsdom has no layout: lengths come as `calc(2 * var(--twake-spacing))`
    const px = (value: string): number => {
      if (value === '' || value === '0') return 0
      const spacing = /^calc\(([\d.]+) \* var\(--twake-spacing\)\)$/.exec(value)
      if (spacing) return parseFloat(spacing[1] ?? '0') * 8
      if (value === 'var(--twake-spacing)') return 8
      return parseFloat(value)
    }

    it.each([false, true])(
      'own %s: the row has the side padding and the bottom margin of a message row',
      isOwn => {
        const ref = getComputedStyle(rowOf(messageBubble(isOwn)))
        // Same lengths as drawn: the bubble row says « 16px », the call row
        // « calc(2 * var(--twake-spacing)) », which is 16 px too
        const expected = [px(ref.paddingLeft), px(ref.paddingRight)]
        document.body.innerHTML = ''
        render({ isOwn, direction: isOwn ? 'out' : 'in' })
        const row = getComputedStyle(rowOf(screen.getByTestId('call-line')))

        expect([px(row.paddingLeft), px(row.paddingRight)]).toEqual(expected)
        expect(px(row.paddingBottom)).toBe(px(ref.paddingBottom))
      }
    )

    // A call is a bubble of its own: it never sticks to the message above,
    // it is spaced as the first message of a group (Clément: « même distance
    // entre les bulles que les messages »)
    it.each([
      ['', false],
      [' (dense)', true]
    ])(
      'the space above a call%s is that of a message starting a group',
      (_label, isDense) => {
        const ref = getComputedStyle(
          rowOf(messageBubble(false, { isFirstOfGroup: true, isDense }))
        ).paddingTop
        document.body.innerHTML = ''
        render({ isDense })
        const top = getComputedStyle(
          rowOf(screen.getByTestId('call-line'))
        ).paddingTop

        expect(top).toBe(ref)
        // not the 0.5 / 0.25 of a message inside a group
        const inGroup = messageBubble(false, { isDense })
        expect(top).not.toBe(getComputedStyle(rowOf(inGroup)).paddingTop)
      }
    )

    it('a received call stands in the column of received bubbles, after the avatar', () => {
      const bubble = messageBubble(false)
      const row = getComputedStyle(rowOf(bubble))
      const spacer = getComputedStyle(bubble.previousElementSibling ?? bubble)
      const gap = getComputedStyle(bubble.parentElement ?? bubble).gap
      const indent = px(row.paddingLeft) + px(spacer.width) + px(gap)
      document.body.innerHTML = ''
      render({ isOwn: false, direction: 'missed' })
      const callRow = getComputedStyle(rowOf(screen.getByTestId('call-line')))
      const call = getComputedStyle(screen.getByTestId('call-line'))

      expect(indent).toBeGreaterThan(0)
      expect(px(callRow.paddingLeft) + px(call.marginLeft)).toBe(indent)
    })

    it('an own call stands on the right, as own bubbles', () => {
      render({ isOwn: true, direction: 'out' })

      expect(
        getComputedStyle(rowOf(screen.getByTestId('call-line'))).justifyContent
      ).toBe('flex-end')
    })
  })

  describe('thread card slot', () => {
    // a negative margin, in px or as the spacing variable of the theme
    const PULLED_OUT = /^(-|calc\(-)/
    const slot = (): CSSStyleDeclaration => {
      const parent = screen.getByTestId('thread-card').parentElement
      if (parent === null) throw new Error('thread card has no parent')
      return getComputedStyle(parent)
    }
    const withThread = (props: Partial<CallLineProps>): void => {
      render({
        children: <div data-testid="thread-card">1 comment</div>,
        ...props
      })
    }

    it('runs out to the edges of the bubble by default (edge-to-edge row card)', () => {
      withThread({})

      expect(slot().marginLeft).toMatch(PULLED_OUT)
      expect(slot().marginRight).toMatch(PULLED_OUT)
      expect(slot().marginBottom).toMatch(PULLED_OUT)
    })

    it('flat display keeps the bubble padding around the thread button', () => {
      withThread({ isFlat: true })

      expect(slot().marginLeft).not.toMatch(PULLED_OUT)
      expect(slot().marginRight).not.toMatch(PULLED_OUT)
      expect(slot().marginBottom).not.toMatch(PULLED_OUT)
    })
  })

  describe('card width', () => {
    const maxWidth = (): string =>
      getComputedStyle(screen.getByTestId('call-line')).maxWidth

    it('flat display lets the card take the whole column up to 420 px, so the title and the thread button hold on one line in a narrow one', () => {
      render({ isFlat: true })

      expect(maxWidth()).toBe('min(100%, 420px)')
    })

    it('takes the whole column up to 360 px otherwise', () => {
      render({})

      expect(maxWidth()).toBe('min(100%, 360px)')
    })
  })
})
