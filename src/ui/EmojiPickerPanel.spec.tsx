/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { renderWithTheme } from '@/test/renderWithTheme'

import { EmojiPickerPanel } from './EmojiPickerPanel'
import { loadEmojiCatalog } from './emojis'

jest.mock('./emojis', () => ({ loadEmojiCatalog: jest.fn() }))

describe('EmojiPickerPanel', () => {
  it('says when the full set did not load, and offers to reload', async () => {
    // A tab opened before a release asks for a data file that is gone
    jest.mocked(loadEmojiCatalog).mockRejectedValue(new Error('ChunkLoadError'))
    renderWithTheme(
      <I18nProvider lang="en">
        <EmojiPickerPanel
          label="React"
          labelFor={emoji => emoji}
          recent={['👍']}
          onPick={() => undefined}
        />
      </I18nProvider>
    )

    expect(
      (await screen.findByTestId('emoji-load-failed')).textContent
    ).toContain('The list of emojis did not load.')
    expect(screen.getByTestId('emoji-reload').textContent).toBe('Reload')
    // The recent emojis stay
    expect(screen.getByRole('button', { name: '👍' })).toBeTruthy()
  })
})
