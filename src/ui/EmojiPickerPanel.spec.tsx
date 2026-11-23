/** @jest-environment jsdom */
import { act, render, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'
import { I18n } from 'twake-i18n'

import { EmojiPickerPanel } from './EmojiPickerPanel'

const theme = createTheme({ cssVariables: true })

// The English names of the emojis: their fetch fails while the network is down
const mockNetwork = { online: false }
jest.mock('emojibase-data/en/compact.json', () => {
  if (!mockNetwork.online) throw new Error('network down')
  return [{ unicode: '😀', label: 'grinning face', group: 0 }]
})

/*
 * Need of 2026-11-22: the emoji names are asked ahead, on idle. When that
 * fetch failed (network down), a picker opened later, the network back,
 * shows the emojis: it does not stay on the recent ones until a reload.
 */
test('a picker opened after a failed load of the emojis shows them once the network is back', async () => {
  const picker = (): ReactElement => (
    <I18n
      lang="en"
      defaultLang="en"
      dictRequire={() => ({})}
      polyglot={null}
      context={null}
    >
      <ThemeProvider theme={theme}>
        <EmojiPickerPanel
          label="Emojis"
          labelFor={emoji => emoji}
          recent={[]}
          onPick={jest.fn()}
        />
      </ThemeProvider>
    </I18n>
  )

  const first = render(picker())
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  expect(screen.queryByRole('button', { name: '😀' })).toBeNull()
  first.unmount()

  mockNetwork.online = true
  render(picker())

  expect(await screen.findByRole('button', { name: '😀' })).toBeTruthy()
})
