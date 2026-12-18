/** @jest-environment jsdom */
import { act, render, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'
import { I18n } from 'twake-i18n'

import { EmojiPickerPanel } from './EmojiPickerPanel'

const theme = createTheme({ cssVariables: true })

const mockNetwork = { online: false }
jest.mock('emojibase-data/en/compact.json', () => {
  if (!mockNetwork.online) throw new Error('network down')
  return [{ unicode: '😀', label: 'grinning face', group: 0 }]
})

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
