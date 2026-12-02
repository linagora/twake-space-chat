/** @jest-environment jsdom */
// D533 (performance): the groups of the picture that are off screen are
// skipped at an estimate of 200 px. Safari 18.2 to 18.4 puts the remembered
// size back without the page zoom: there the skipping is off.
import { render, screen } from '@testing-library/react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'
import { I18n } from 'twake-i18n'

import {
  CHROMIUM,
  containKeywords,
  SAFARI_17,
  SAFARI_18_3,
  SAFARI_26,
  skippingOf
} from '@/test/skippedOffScreen'

import { EmojiPicker } from './EmojiPicker'

const groupOf = (): Element => {
  render(
    <I18n
      lang="en"
      defaultLang="en"
      dictRequire={() => ({})}
      polyglot={null}
      context={null}
    >
      <ThemeProvider theme={createTheme({ cssVariables: true })}>
        <EmojiPicker
          label="Emojis"
          categories={[{ label: 'Smileys', emojis: ['😀', '😃'] }]}
          labelFor={emoji => `Insert ${emoji}`}
          search={{
            label: 'Search',
            resultsLabel: 'Results',
            emptyLabel: 'Nothing',
            find: () => []
          }}
          onPick={() => undefined}
        />
      </ThemeProvider>
    </I18n>
  )
  return screen.getByRole('group', { name: 'Smileys' })
}

describe('EmojiPicker, off-screen skipping', () => {
  it('skips a group off screen at 200 px outside an affected WebKit', () => {
    expect(skippingOf(groupOf(), CHROMIUM)).toMatchObject({
      contentVisibility: 'auto',
      containIntrinsicSize: 'auto 200px'
    })
  })

  it('draws the group whole, never skipped, in an affected WebKit', () => {
    expect(skippingOf(groupOf(), SAFARI_18_3).contentVisibility).toBe('visible')
  })

  it('names the affected WebKit by CSS alone, with one @supports rule', () => {
    expect(skippingOf(groupOf(), CHROMIUM).supportsConditions).toEqual([
      '(font: -apple-system-body) and (content-visibility: auto) and (not (anchor-name: --a))'
    ])
  })

  // `content-visibility: auto` also gives layout, style and paint containment
  // (stacking context, whole-pixel placement, clip: D492, D410): turning the
  // skipping off must not lose it.
  it('keeps layout, style and paint containment of the group in an affected WebKit', () => {
    expect(containKeywords(skippingOf(groupOf(), SAFARI_18_3).contain)).toEqual(
      ['layout', 'paint', 'style']
    )
  })

  it('declares no containment of its own of the group elsewhere', () => {
    expect(skippingOf(groupOf(), CHROMIUM).contain).toBe('')
  })

  // Safari 16 and 17 know no `content-visibility`: a `contain` of ours would
  // clip what overflows (the quick reactions) and make it unclickable.
  it('declares no containment in a WebKit that knows no content-visibility', () => {
    expect(skippingOf(groupOf(), SAFARI_17).contain).toBe('')
  })

  it('keeps the skipping in a WebKit that knows anchor-name', () => {
    expect(skippingOf(groupOf(), SAFARI_26)).toMatchObject({
      contentVisibility: 'auto',
      contain: ''
    })
  })
})
