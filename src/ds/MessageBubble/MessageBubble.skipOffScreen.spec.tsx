/** @jest-environment jsdom */
// D533 (performance): off-screen messages are skipped at an estimate of 64 px.
// Safari 18.2 to 18.4 puts the remembered size back without the page zoom, so
// messages of varying height tremble: there the skipping is off.
import { renderWithTheme } from '@/test/renderWithTheme'
import {
  CHROMIUM,
  containKeywords,
  SAFARI_17,
  SAFARI_18_3,
  SAFARI_26,
  skippingOf
} from '@/test/skippedOffScreen'

import { MessageBubble } from './MessageBubble'

const rowOf = (): Element => {
  const { getByTestId } = renderWithTheme(
    <MessageBubble
      isOwn={false}
      author="Alice"
      content="ok"
      time="10:31"
      isFirstOfGroup
    />
  )
  const row = getByTestId('message-bubble').closest('[data-message]')
  if (!row) throw new Error('no message row rendered')
  return row
}

describe('MessageBubble, off-screen skipping', () => {
  it('skips the message off screen at 64 px outside an affected WebKit', () => {
    expect(skippingOf(rowOf(), CHROMIUM)).toMatchObject({
      contentVisibility: 'auto',
      containIntrinsicSize: 'auto 64px'
    })
  })

  it('draws the message whole, never skipped, in an affected WebKit', () => {
    expect(skippingOf(rowOf(), SAFARI_18_3).contentVisibility).toBe('visible')
  })

  it('names the affected WebKit by CSS alone, with one @supports rule', () => {
    expect(skippingOf(rowOf(), CHROMIUM).supportsConditions).toEqual([
      '(font: -apple-system-body) and (content-visibility: auto) and (not (anchor-name: --a))'
    ])
  })

  // `content-visibility: auto` also gives layout, style and paint containment
  // (stacking context, whole-pixel placement, clip: D492, D410): turning the
  // skipping off must not lose it.
  it('keeps layout, style and paint containment of the message in an affected WebKit', () => {
    expect(containKeywords(skippingOf(rowOf(), SAFARI_18_3).contain)).toEqual([
      'layout',
      'paint',
      'style'
    ])
  })

  it('declares no containment of its own of the message elsewhere', () => {
    expect(skippingOf(rowOf(), CHROMIUM).contain).toBe('')
  })

  // Safari 16 and 17 know no `content-visibility`: a `contain` of ours would
  // clip what overflows (the quick reactions) and make it unclickable.
  it('declares no containment in a WebKit that knows no content-visibility', () => {
    expect(skippingOf(rowOf(), SAFARI_17).contain).toBe('')
  })

  it('keeps the skipping in a WebKit that knows anchor-name', () => {
    expect(skippingOf(rowOf(), SAFARI_26)).toMatchObject({
      contentVisibility: 'auto',
      contain: ''
    })
  })
})
