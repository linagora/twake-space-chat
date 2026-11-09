/** @jest-environment jsdom */
// On a touch screen iOS zooms the page into a field whose text is under
// 16 px, and does not zoom back out (Emil skills audit, mobile-native §4,
// D634): every search field of Chat is 16 px there, and stays as drawn with a
// mouse.
import { screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { I18n } from 'twake-i18n'

import { renderWithTheme } from '@/test/renderWithTheme'

import { EmojiPicker } from '../EmojiPicker/EmojiPicker'
import { GifPicker } from '../GifPicker/GifPicker'
import { SidebarHeader } from '../SidebarHeader/SidebarHeader'

/** A screen whose only pointer is a finger (`coarse`), or a mouse (`fine`). */
function pointerIs(kind: 'coarse' | 'fine'): void {
  window.matchMedia = jest.fn((query: string) => ({
    matches:
      kind === 'coarse'
        ? /pointer:\s*coarse|hover:\s*none/.test(query)
        : /pointer:\s*fine|hover:\s*hover/.test(query),
    media: query,
    onchange: null,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn()
  }))
}

const inEnglish = (ui: ReactElement): ReactElement => (
  <I18n
    lang="en"
    defaultLang="en"
    dictRequire={() => ({})}
    polyglot={null}
    context={null}
  >
    {ui}
  </I18n>
)

/**
 * The size of the text typed in `input`: jsdom does not inherit font-size,
 * the nearest element that sets one gives it, as a browser would.
 */
function fontSizeOf(input: HTMLElement): number {
  for (let at: Element | null = input; at; at = at.parentElement) {
    const size = getComputedStyle(at).fontSize
    if (size) return parseFloat(size)
  }
  return NaN
}

const searchFields: Record<string, () => void> = {
  'the search of the room list': () => {
    renderWithTheme(
      inEnglish(
        <SidebarHeader
          title="Chat"
          search={{ placeholder: 'Search', value: '', onChange: jest.fn() }}
        />
      )
    )
  },
  'the search of the emoji picker': () => {
    renderWithTheme(
      inEnglish(
        <EmojiPicker
          label="Emojis"
          categories={[{ label: 'Smileys', emojis: ['😀'] }]}
          labelFor={emoji => `Insert ${emoji}`}
          search={{
            label: 'Search',
            resultsLabel: 'Results',
            emptyLabel: 'Nothing',
            find: () => []
          }}
          onPick={jest.fn()}
        />
      )
    )
  },
  'the search of the GIF picker': () => {
    renderWithTheme(
      inEnglish(
        <GifPicker
          label="GIFs"
          searchPlaceholder="Search"
          query=""
          onQueryChange={jest.fn()}
          gifs={[]}
          isLoading={false}
          message={null}
          loadMoreLabel="More"
          onLoadMore={null}
          onPick={jest.fn()}
        />
      )
    )
  }
}

const matchMedia = window.matchMedia
afterEach(() => {
  window.matchMedia = matchMedia
})

describe.each(Object.entries(searchFields))('%s', (_name, render) => {
  it('is 16 px on a touch screen, so that iOS does not zoom into it', () => {
    pointerIs('coarse')
    render()
    expect(fontSizeOf(screen.getByRole('textbox'))).toBeGreaterThanOrEqual(16)
  })

  it('keeps its small size with a mouse', () => {
    pointerIs('fine')
    render()
    expect(fontSizeOf(screen.getByRole('textbox'))).toBe(14)
  })
})
