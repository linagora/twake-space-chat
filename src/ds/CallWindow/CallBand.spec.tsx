/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'
import { PHONE, valueOf } from '@/test/touchScreen'

import { CallBand } from './CallBand'

const LOOKS = ['background-color', 'opacity', 'filter', 'transform']

describe('CallBand', () => {
  it('expands the call when pressed anywhere', () => {
    const onClick = jest.fn()
    renderWithTheme(
      <CallBand
        label="In a call"
        actionLabel="Expand"
        icon={null}
        onClick={onClick}
      />
    )

    fireEvent.click(screen.getByTestId('call-band'))

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('looks pressed while the finger is on it', () => {
    renderWithTheme(
      <CallBand
        label="In a call"
        actionLabel="Expand"
        icon={null}
        onClick={jest.fn()}
      />
    )
    const band = screen.getByTestId('call-band')

    const rest = LOOKS.map(look => valueOf(band, look, { screen: PHONE }))
    const pressed = LOOKS.map(look =>
      valueOf(band, look, { screen: PHONE, state: ':active' })
    )

    expect(pressed).not.toEqual(rest)
  })
})
