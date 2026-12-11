/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { isolatesText } from '@/test/isolatesText'
import { entranceOf } from '@/test/motion'
import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { EASE_OUT } from '../motion'
import { StatusLine } from './StatusLine'

describe('StatusLine', () => {
  it('joins the status and the presence', () => {
    renderWithTheme(
      <StatusLine status="🌴 En congés" presence="Seen 5 h ago" />
    )
    expect(screen.getByTestId('status-line').textContent).toBe(
      '🌴 En congés·Seen 5 h ago'
    )
  })

  it('cuts the status, never the presence', () => {
    renderWithTheme(<StatusLine status="long" presence="Online" />)
    const status = getComputedStyle(screen.getByTestId('status-line-status'))
    expect(status.textOverflow).toBe('ellipsis')
    const presence = getComputedStyle(
      screen.getByTestId('status-line-presence')
    )
    expect(presence.flexShrink).toBe('0')
  })

  it('shows the presence alone without a status', () => {
    renderWithTheme(<StatusLine presence="Online" />)
    expect(screen.queryByTestId('status-line-status')).toBeNull()
    expect(screen.getByTestId('status-line').textContent).toBe('Online')
  })

  it('lets what is typed win', () => {
    renderWithTheme(
      <StatusLine typing="Ana is typing…" status="Away" presence="Online" />
    )
    expect(screen.getByTestId('status-line').textContent).toBe('Ana is typing…')
  })

  it('draws nothing without text', () => {
    renderWithTheme(<StatusLine />)
    expect(screen.queryByTestId('status-line')).toBeNull()
  })
})

// Emil skills audit (break-ui, report E #5), asked by Clément, 2026-11-09:
// a status written in Arabic, cut by the ellipsis, loses its end, never its
// start (D632).
describe('StatusLine, a status written right to left', () => {
  it('takes its direction from its words', () => {
    renderWithTheme(
      <StatusLine status="في إجازة حتى الأحد" presence="Online" />
    )

    expect(isolatesText('في إجازة حتى الأحد')).toBe(true)
  })
})

// « In a meeting until 15:00 » (Twake Calendar): the text comes ready from
// the screen, the line only draws it
describe('StatusLine, the busy line', () => {
  it('draws the meeting the person is in', () => {
    renderWithTheme(
      <StatusLine busy="In a meeting until 15:00" presence="Online" />
    )

    expect(screen.getByTestId('status-line-busy').textContent).toBe(
      'In a meeting until 15:00'
    )
    expect(screen.getByTestId('status-line-presence').textContent).toBe(
      'Online'
    )
  })

  it('draws it alone when the person wrote no status and has no presence', () => {
    renderWithTheme(<StatusLine busy="In a meeting until 15:00" />)

    expect(screen.getByTestId('status-line').textContent).toBe(
      'In a meeting until 15:00'
    )
  })

  it('lets what is typed win', () => {
    renderWithTheme(
      <StatusLine typing="Ana is typing…" busy="In a meeting until 15:00" />
    )

    expect(screen.getByTestId('status-line').textContent).toBe('Ana is typing…')
  })

  it('draws nothing more when the person is not busy', () => {
    renderWithTheme(<StatusLine busy={null} presence="Online" />)

    expect(screen.queryByTestId('status-line-busy')).toBeNull()
    expect(screen.getByTestId('status-line').textContent).toBe('Online')
  })
})

describe('StatusLine, its swap', () => {
  it('fades the line that replaces the typing on a curve of the app', () => {
    const { rerender } = renderWithTheme(
      <StatusLine typing="Ana is typing…" presence="Online" />
    )
    // Drawn with the header: nothing moves
    expect(entranceOf(screen.getByTestId('status-line'))).toBeNull()

    rerender(themed(<StatusLine presence="Online" />))

    const fade = entranceOf(screen.getByTestId('status-line'))
    expect(fade?.ms).toBe(150)
    expect(fade?.easing).toBe(EASE_OUT)
  })
})
