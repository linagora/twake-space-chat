/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { Composer } from './Composer'

const theme = createTheme({ cssVariables: true })

// Need (Clément, 2026-11-16, D694 reversed): no expand button. The field
// grows with the message up to 60% of the window height, always, in both
// styles; past it, the user scrolls inside the field.
const renderComposer = (props: Record<string, unknown> = {}): void => {
  render(
    <ThemeProvider theme={theme}>
      <Composer
        placeholder="Message"
        attachLabel="Attach"
        sendLabel="Send"
        onSend={() => undefined}
        {...props}
      />
    </ThemeProvider>
  )
}

const field = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'Message' })

const typeInto = (value: string): void => {
  field().focus()
  field().textContent = value
  const node = field().firstChild ?? field()
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(field())
}

describe.each(['new', 'compact'] as const)(
  'Composer growth, %s style',
  layout => {
    it('has no expand button, even when the old props are passed', () => {
      renderComposer({
        layout,
        expandLabel: 'Expand the message field',
        onExpandChange: jest.fn()
      })
      expect(screen.queryByTestId('composer-expand')).toBeNull()
      expect(
        screen.queryByRole('button', { name: 'Expand the message field' })
      ).toBeNull()
    })

    it('caps the field at 60% of the window height, empty or full', () => {
      renderComposer({ layout })
      expect(getComputedStyle(field()).maxHeight).toMatch(/60\s*(dvh|vh|svh)/)
      typeInto(
        Array.from({ length: 80 }, (_, i) => `line ${String(i)}`).join('\n')
      )
      expect(getComputedStyle(field()).maxHeight).toMatch(/60\s*(dvh|vh|svh)/)
    })

    it('scrolls inside the field once it reaches the cap', () => {
      renderComposer({ layout })
      typeInto(
        Array.from({ length: 80 }, (_, i) => `line ${String(i)}`).join('\n')
      )
      expect(getComputedStyle(field()).overflowY).toBe('auto')
    })
  }
)
