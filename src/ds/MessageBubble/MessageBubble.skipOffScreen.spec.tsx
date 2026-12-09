/** @jest-environment jsdom */
// D533 (performance): off-screen messages are skipped at an estimate of 64 px.
// Paint containment (which `content-visibility: auto` brings) clips the quick
// reactions shown above the top of the row. Chromium and Firefox widen the clip
// with `overflow-clip-margin`; WebKit (every Safari) has none, so there a
// message is never skipped and keeps layout and style containment only.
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
  it('skips the message off screen at 64 px where overflow-clip-margin is known', () => {
    expect(skippingOf(rowOf(), CHROMIUM)).toMatchObject({
      contentVisibility: 'auto',
      containIntrinsicSize: 'auto 64px'
    })
  })

  it.each([
    ['Safari 18.3', SAFARI_18_3],
    ['Safari 26', SAFARI_26]
  ])('draws the message whole, never skipped, in %s', (_name, engine) => {
    expect(skippingOf(rowOf(), engine).contentVisibility).toBe('visible')
  })

  it('names that engine by CSS alone, with one @supports rule', () => {
    expect(skippingOf(rowOf(), CHROMIUM).supportsConditions).toEqual([
      '(content-visibility: auto) and (not (overflow-clip-margin: 1px))'
    ])
  })

  // No paint containment there: it would clip the quick reactions.
  it.each([
    ['Safari 18.3', SAFARI_18_3],
    ['Safari 26', SAFARI_26]
  ])('keeps layout and style containment, no paint, in %s', (_name, engine) => {
    expect(containKeywords(skippingOf(rowOf(), engine).contain)).toEqual([
      'layout',
      'style'
    ])
  })

  it('declares no containment of its own of the message where overflow-clip-margin is known', () => {
    expect(skippingOf(rowOf(), CHROMIUM).contain).toBe('')
  })

  // Safari 16 and 17 know no `content-visibility`: a `contain` of ours would
  // clip what overflows (the quick reactions) and make it unclickable.
  it('declares no containment in a WebKit that knows no content-visibility', () => {
    expect(skippingOf(rowOf(), SAFARI_17).contain).toBe('')
  })
})
