/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'

import { CheckCircle } from './CheckCircle'

describe('CheckCircle', () => {
  it('grows the tick of a press, not the one drawn ticked with its list', () => {
    const { rerender } = render(<CheckCircle isChecked />)
    expect(screen.queryByTestId('tick')).toBeNull()

    rerender(<CheckCircle isChecked={false} />)
    rerender(<CheckCircle isChecked />)
    expect(screen.getByTestId('tick')).toBeTruthy()
  })
})
