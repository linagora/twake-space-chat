/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'
import { I18n } from 'twake-i18n'

import { EmojiPickerPanel } from './lazyPanels'

const theme = createTheme({ cssVariables: true })

const sizeOf = (
  element: Element
): { width: string; height: string; padding: string } => {
  const { width, height, padding } = getComputedStyle(element)
  return { width, height, padding }
}

// A popover is placed once, when it opens: while the chunk of the picker loads,
// its content must already take the room of the picker, or the popover opens
// past the edge of the screen. Layout itself is proved by the e2e test
test('the emoji picker takes its full size while its chunk loads', async () => {
  const { container } = render(
    <I18n
      lang="en"
      defaultLang="en"
      dictRequire={() => ({})}
      polyglot={null}
      context={null}
    >
      <ThemeProvider theme={theme}>
        <EmojiPickerPanel label="Emojis" labelFor={e => e} onPick={jest.fn()} />
      </ThemeProvider>
    </I18n>
  )

  const loading = container.firstElementChild
  if (!loading) throw new Error('nothing holds the room of the picker')
  const reserved = sizeOf(loading)
  expect(reserved.width).toBe('352px')

  expect(sizeOf(await screen.findByTestId('emoji-picker'))).toEqual(reserved)
})
