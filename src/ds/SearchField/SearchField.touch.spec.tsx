/** @jest-environment jsdom */
import { screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { I18n } from 'twake-i18n'

import { renderWithTheme } from '@/test/renderWithTheme'

import { EmojiPicker } from '../EmojiPicker/EmojiPicker'
import { GifPicker } from '../GifPicker/GifPicker'
import { SidebarHeader } from '../SidebarHeader/SidebarHeader'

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

function fontSizeOf(input: HTMLElement): number {
  for (let at: Element | null = input; at; at = at.parentElement) {
    const size = getComputedStyle(at).fontSize
    if (size) return parseFloat(size)
  }
  return NaN
}

// jsdom does not evaluate media queries: what is checkable is the rule the
// theme writes for a mouse from md up, which the browser then applies
function mouseRules(): string {
  return Array.from(document.styleSheets)
    .flatMap(sheet => Array.from(sheet.cssRules))
    .map(rule => rule.cssText)
    .filter(text => text.includes('not (pointer: coarse)'))
    .join('\n')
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
    screen.getByRole('textbox')
    expect(mouseRules()).toContain('height: 23px')
  })
})
