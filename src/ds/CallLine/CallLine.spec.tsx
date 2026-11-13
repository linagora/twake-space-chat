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

import { renderWithTheme } from '@/test/renderWithTheme'

import { CallLine, type CallLineProps } from './CallLine'

const render = (props: Partial<CallLineProps> = {}): void => {
  renderWithTheme(
    <CallLine
      isOwn={false}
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
    [false, false, 'Incoming Call', 'Missed', 'error'],
    [false, true, 'Incoming Video Call', 'Missed', 'error'],
    [true, false, 'Outgoing Call', 'Canceled', 'error'],
    [true, true, 'Outgoing Video Call', 'Canceled', 'error'],
    [false, true, 'Incoming Video Call', '16 min 48 sec', 'success'],
    [true, false, 'Outgoing Call', '56 sec', 'success']
  ] as const)(
    'own %s, video %s: shows « %s », « %s », the time, and is named by both',
    (isOwn, isVideo, title, status, tone) => {
      render({ isOwn, isVideo, title, status, tone })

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
      expect(arrow.dataset.direction).toBe(isOwn ? 'out' : 'in')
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

    render({ status: '16 min 48 sec', tone: 'success' })
    const green = color(screen.getByTestId('call-line-status'))
    expect(green).not.toBe(red)
    expect(screen.queryByTestId('call-line-arrow')).not.toBeNull()
  })

  it('has no action: no button, no menu', () => {
    render()

    expect(screen.queryAllByRole('button')).toEqual([])
    expect(screen.queryByRole('menu')).toBeNull()
  })
})
