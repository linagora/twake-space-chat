/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'
import { type ReactElement, useState } from 'react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { MarkdownField } from './MarkdownField'

const theme = createTheme({ cssVariables: true })

// The field as a screen holds it: its text kept by the parent
function Field(): ReactElement {
  const [value, setValue] = useState('')
  return (
    <MarkdownField
      value={value}
      placeholder="Write a message"
      maxRows={5}
      inputRef={jest.fn()}
      onChange={next => {
        setValue(next)
      }}
      aria={{ 'aria-label': 'Message' }}
      testId="field"
    />
  )
}

const renderField = (): HTMLElement => {
  render(
    <ThemeProvider theme={theme}>
      <Field />
    </ThemeProvider>
  )
  return screen.getByRole('textbox', { name: 'Message' })
}

// The placeholder is drawn while the field carries data-empty
describe('the placeholder of the message field', () => {
  it('shows while the field is empty', () => {
    expect(renderField().hasAttribute('data-empty')).toBe(true)
  })

  it('hides as soon as a dead key shows its provisional character', () => {
    // US International: « ' » opens a composition and shows in the field
    const field = renderField()
    fireEvent.compositionStart(field)
    field.textContent = "'"
    fireEvent.input(field)

    expect(field.hasAttribute('data-empty')).toBe(false)
  })

  it('comes back when the composition is cancelled and the field is empty again', () => {
    const field = renderField()
    fireEvent.compositionStart(field)
    field.textContent = "'"
    fireEvent.input(field)
    field.textContent = ''
    fireEvent.input(field)
    fireEvent.compositionEnd(field)

    expect(field.hasAttribute('data-empty')).toBe(true)
  })

  it('comes back when the composition ends on an empty field without a last input', () => {
    const field = renderField()
    fireEvent.compositionStart(field)
    field.textContent = "'"
    fireEvent.input(field)
    field.textContent = ''
    fireEvent.compositionEnd(field)

    expect(field.hasAttribute('data-empty')).toBe(true)
  })

  it('comes back when the field loses the focus mid-composition, its text gone', () => {
    // Some browsers drop the provisional character on blur, without a
    // compositionend nor an input
    const field = renderField()
    field.focus()
    fireEvent.compositionStart(field)
    field.textContent = "'"
    fireEvent.input(field)
    expect(field.hasAttribute('data-empty')).toBe(false)

    field.textContent = ''
    fireEvent.blur(field)

    expect(field.hasAttribute('data-empty')).toBe(true)
  })
})

// The placeholder is drawn by the `::before` of the empty field: it must take
// the padding of the field, so it starts where the caret does.
describe('the placeholder of the message field, its place', () => {
  it('takes the padding of the field', () => {
    renderField()

    const rules: CSSStyleRule[] = []
    const visit = (list: CSSRuleList): void => {
      for (const rule of Array.from(list)) {
        if (rule instanceof CSSStyleRule) rules.push(rule)
        else if ('cssRules' in rule) visit(rule.cssRules as CSSRuleList)
      }
    }
    for (const sheet of Array.from(document.styleSheets)) visit(sheet.cssRules)
    const placeholder = rules.find(
      rule =>
        rule.selectorText.includes('[data-empty]::before') &&
        rule.style.getPropertyValue('content').includes('data-placeholder')
    )

    expect(placeholder?.style.getPropertyValue('padding')).toBe('inherit')
  })
})
