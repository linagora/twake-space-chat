/** @jest-environment jsdom */
// Need of 2026-12-03 (Emil audit, mobile-native §4, D635): iOS zooms the page
// into a field whose text is under 16 px and does not zoom back out. The
// « small » text size of the settings (D261) makes every size of the theme
// 0.9 times: a field typed in under a finger fell to 14.4 px. On a touch
// screen what is typed in a form field is 16 px at least, whatever the text
// size; with a mouse the size of the settings is kept.
import { screen } from '@testing-library/react'

import { MenuItem, Select, TextField } from '@linagora/twake-mui'

import { TextScale } from '@/app/textScale'
import { renderWithTheme } from '@/test/renderWithTheme'
import { DESKTOP, PHONE, fontSizeOf } from '@/test/touchScreen'
import { type TextSize } from '@/ui/displayPreferences'

function renderFields(size: TextSize): void {
  renderWithTheme(
    <TextScale size={size}>
      <TextField label="Name" />
      <TextField label="About" multiline />
      <TextField label="Search" size="small" />
      <Select value="a" aria-label="Choice">
        <MenuItem value="a">A</MenuItem>
      </Select>
    </TextScale>
  )
}

const typed = (): [string, HTMLElement][] => [
  ['a text field', screen.getByRole('textbox', { name: 'Name' })],
  ['a multiline field', screen.getByRole('textbox', { name: 'About' })],
  ['a small field', screen.getByRole('textbox', { name: 'Search' })],
  ['a select', screen.getByRole('combobox')]
]

describe('the text typed in a form field, by text size', () => {
  it.each(['small', 'normal', 'large'] as const)(
    'is 16 px at least on a touch screen at the %s text size',
    size => {
      renderFields(size)

      const smallest = typed().map(([name, field]) => [
        name,
        Math.min(fontSizeOf(field, { screen: PHONE }), 16)
      ])
      expect(smallest).toEqual(typed().map(([name]) => [name, 16]))
    }
  )

  it('keeps the small size of the settings with a mouse', () => {
    renderFields('small')

    for (const [, field] of typed()) {
      expect(fontSizeOf(field, { screen: DESKTOP })).toBeLessThan(16)
    }
  })

  it('still grows with the large text size on a touch screen', () => {
    renderFields('large')

    for (const [, field] of typed()) {
      expect(fontSizeOf(field, { screen: PHONE })).toBeGreaterThan(16)
    }
  })
})
