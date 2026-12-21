/** @jest-environment jsdom */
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
      { isFirstOfGroup = false, isDense = false, isAllLeft = false } = {}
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
          isAllLeft={isAllLeft}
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
        const expected = [px(ref.paddingLeft), px(ref.paddingRight)]
        document.body.innerHTML = ''
        render({ isOwn, direction: isOwn ? 'out' : 'in' })
        const row = getComputedStyle(rowOf(screen.getByTestId('call-line')))

        expect([px(row.paddingLeft), px(row.paddingRight)]).toEqual(expected)
        expect(px(row.paddingBottom)).toBe(px(ref.paddingBottom))
      }
    )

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

    describe('all on the left (flat)', () => {
      const flatTextIndent = (isOwn: boolean): number => {
        renderWithTheme(
          <MessageBubble
            isOwn={isOwn}
            author="Alice"
            content="hello"
            time="10:31"
            isFirstOfGroup
            isLastOfGroup
            isAllLeft
          />
        )
        const text = screen.getByText('hello')
        const row = rowOf(text)
        let left = px(getComputedStyle(row).paddingLeft)
        for (
          let el: HTMLElement | null = text;
          el && el !== row;
          el = el.parentElement
        ) {
          const style = getComputedStyle(el)
          const siblings = Array.from(el.parentElement?.children ?? [])
          const parent = getComputedStyle(el.parentElement ?? el)
          const before =
            parent.flexDirection === 'column'
              ? []
              : siblings.slice(0, siblings.indexOf(el))
          left += px(style.marginLeft) + px(style.paddingLeft)
          for (const sibling of before) {
            left += px(getComputedStyle(sibling).width) + px(parent.gap)
          }
        }
        document.body.innerHTML = ''
        return left
      }

      const cardIndent = (isOwn: boolean): number => {
        render({ isOwn, isFlat: true, direction: isOwn ? 'out' : 'in' })
        const row = getComputedStyle(rowOf(screen.getByTestId('call-line')))
        const call = getComputedStyle(screen.getByTestId('call-line'))
        return px(row.paddingLeft) + px(call.marginLeft)
      }

      it.each([false, true])('own %s: the call stands on the left', isOwn => {
        render({ isOwn, isFlat: true, direction: isOwn ? 'out' : 'in' })

        expect(
          getComputedStyle(rowOf(screen.getByTestId('call-line')))
            .justifyContent
        ).toBe('flex-start')
      })

      it.each([false, true])(
        'own %s: the left edge of the card is that of the text of a flat message',
        isOwn => {
          const expected = flatTextIndent(isOwn)

          expect(expected).toBeGreaterThan(16 + 32)
          expect(cardIndent(isOwn)).toBe(expected)
        }
      )
    })

    it('with bubbles, an own call has no indent and stands on the right', () => {
      render({ isOwn: true, isFlat: false, direction: 'out' })
      const row = getComputedStyle(rowOf(screen.getByTestId('call-line')))
      const call = getComputedStyle(screen.getByTestId('call-line'))

      expect(row.justifyContent).toBe('flex-end')
      expect(px(call.marginLeft)).toBe(0)
    })

    it('an own call stands on the right, as own bubbles', () => {
      render({ isOwn: true, direction: 'out' })

      expect(
        getComputedStyle(rowOf(screen.getByTestId('call-line'))).justifyContent
      ).toBe('flex-end')
    })
  })

  describe('thread card slot', () => {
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
