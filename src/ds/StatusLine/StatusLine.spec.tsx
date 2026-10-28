/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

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
