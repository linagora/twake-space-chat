/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { preferReducedMotion } from '@/test/motion'
import { renderWithTheme } from '@/test/renderWithTheme'

import { FilterChips } from './FilterChips'

// jsdom has no PointerEvent: its fallback drops the pointer type and id
class TestPointerEvent extends MouseEvent {
  pointerId: number
  pointerType: string
  constructor(
    type: string,
    init: MouseEventInit & { pointerId?: number; pointerType?: string } = {}
  ) {
    super(type, init)
    this.pointerId = init.pointerId ?? 1
    this.pointerType = init.pointerType ?? 'mouse'
  }
}
Object.assign(window, { PointerEvent: TestPointerEvent })
Element.prototype.setPointerCapture = (): void => undefined

const options = [
  { value: 'a', label: 'A' },
  { value: 'b', label: 'B' }
]
const labels = { more: 'More filters', back: 'Previous filters' }

function widths(row: HTMLElement, scrollWidth: number): void {
  Object.defineProperty(row, 'scrollWidth', { value: scrollWidth })
  Object.defineProperty(row, 'clientWidth', { value: 100 })
}

describe('FilterChips', () => {
  it('shows an arrow only on the side where chips are hidden', () => {
    renderWithTheme(
      <FilterChips
        label="Views"
        data-testid="f"
        options={options}
        value="a"
        onChange={() => undefined}
        scrollLabels={labels}
      />
    )
    const row = screen.getByTestId('f')
    expect(screen.queryByLabelText('More filters')).toBeNull()
    widths(row, 300)
    fireEvent.scroll(row)
    expect(screen.getByLabelText('More filters')).toBeTruthy()
    expect(screen.queryByLabelText('Previous filters')).toBeNull()
    row.scrollLeft = 200
    fireEvent.scroll(row)
    expect(screen.queryByLabelText('More filters')).toBeNull()
    expect(screen.getByLabelText('Previous filters')).toBeTruthy()
  })

  // An arrow scrolls the row smoothly, but not for whoever asks the system to
  // reduce motion: a smooth scroll asked from script ignores the CSS of the
  // theme (Emil skills audit, Dxxx; RGAA 13.8)
  describe('its arrows', () => {
    const scrollBy = jest.fn()
    beforeEach(() => {
      scrollBy.mockClear()
      HTMLElement.prototype.scrollBy = scrollBy
    })

    const pressMore = (): void => {
      renderWithTheme(
        <FilterChips
          label="Views"
          data-testid="f"
          options={options}
          value="a"
          onChange={() => undefined}
          scrollLabels={labels}
        />
      )
      const row = screen.getByTestId('f')
      widths(row, 300)
      fireEvent.scroll(row)
      fireEvent.click(screen.getByLabelText('More filters'))
    }

    it('scroll the row at once with « reduce motion »', () => {
      preferReducedMotion(true)
      pressMore()
      expect(scrollBy).toHaveBeenCalledWith(
        expect.objectContaining({ behavior: 'auto' })
      )
    })

    it('scroll the row smoothly otherwise', () => {
      preferReducedMotion(false)
      pressMore()
      expect(scrollBy).toHaveBeenCalledWith(
        expect.objectContaining({ behavior: 'smooth' })
      )
    })
  })

  describe('dragged with the mouse', () => {
    function aRow(
      onChange: (value: string) => void = () => undefined
    ): HTMLElement {
      renderWithTheme(
        <FilterChips
          label="Views"
          data-testid="f"
          options={options}
          value="a"
          onChange={onChange}
          scrollLabels={labels}
        />
      )
      const row = screen.getByTestId('f')
      widths(row, 300)
      row.scrollLeft = 100
      return row
    }

    it('scrolls the row while the button is held', () => {
      const row = aRow()
      fireEvent.pointerDown(row, { button: 0, buttons: 1, clientX: 100 })
      fireEvent.pointerMove(row, { buttons: 1, clientX: 60 })
      expect(row.scrollLeft).toBe(140)
    })

    it('no longer scrolls once the button was let go outside the row', () => {
      const row = aRow()
      fireEvent.pointerDown(row, { button: 0, buttons: 1, clientX: 100 })
      // The release happened elsewhere, before any capture: the row never
      // heard of it. The pointer comes back over it, no button pressed
      fireEvent.pointerMove(row, { buttons: 0, clientX: 40 })
      fireEvent.pointerMove(row, { buttons: 0, clientX: 20 })
      expect(row.scrollLeft).toBe(100)
    })

    it('a drag that ends on a chip does not pick it; a plain click does', () => {
      const onChange = jest.fn()
      aRow(onChange)
      const chip = screen.getByRole('button', { name: 'B' })
      fireEvent.pointerDown(chip, { button: 0, buttons: 1, clientX: 100 })
      fireEvent.pointerMove(chip, { buttons: 1, clientX: 80 })
      fireEvent.pointerUp(chip, { button: 0, buttons: 0, clientX: 80 })
      fireEvent.click(chip)
      expect(onChange).not.toHaveBeenCalled()
      fireEvent.pointerDown(chip, { button: 0, buttons: 1, clientX: 100 })
      fireEvent.pointerUp(chip, { button: 0, buttons: 0, clientX: 100 })
      fireEvent.click(chip)
      expect(onChange).toHaveBeenCalledWith('b')
    })

    it('takes a press that slips under 4 px for a click, 4 px for a drag', () => {
      const row = aRow()
      fireEvent.pointerDown(row, { button: 0, buttons: 1, clientX: 100 })
      fireEvent.pointerMove(row, { buttons: 1, clientX: 97 })
      expect(row.scrollLeft).toBe(100)
      fireEvent.pointerMove(row, { buttons: 1, clientX: 96 })
      expect(row.scrollLeft).toBe(104)
    })

    it('picks a chip from the keyboard right after a drag', () => {
      const onChange = jest.fn()
      aRow(onChange)
      const chip = screen.getByRole('button', { name: 'B' })
      fireEvent.pointerDown(chip, { button: 0, buttons: 1, clientX: 100 })
      fireEvent.pointerMove(chip, { buttons: 1, clientX: 80 })
      fireEvent.pointerUp(chip, { button: 0, buttons: 0, clientX: 80 })
      fireEvent.click(chip)
      // Enter on the chip: a click with no press of the pointer before
      fireEvent.click(chip)
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onChange).toHaveBeenCalledWith('b')
    })

    it('picks a chip from the keyboard with no press before', () => {
      const onChange = jest.fn()
      aRow(onChange)
      fireEvent.click(screen.getByRole('button', { name: 'B' }))
      expect(onChange).toHaveBeenCalledWith('b')
    })

    it('leaves a finger to the native scroll: no scroll by script', () => {
      const row = aRow()
      const touch = { pointerType: 'touch', buttons: 1 }
      fireEvent.pointerDown(row, { ...touch, button: 0, clientX: 100 })
      fireEvent.pointerMove(row, { ...touch, clientX: 40 })
      expect(row.scrollLeft).toBe(100)
    })
  })
})
