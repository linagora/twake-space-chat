/** @jest-environment jsdom */
import { renderWithTheme } from '@/test/renderWithTheme'
import {
  CHROMIUM,
  containKeywords,
  SAFARI_17,
  SAFARI_18_3,
  SAFARI_26,
  skippingOf
} from '@/test/skippedOffScreen'

import { RoomRow } from './RoomRow'

const rowOf = (props: { isDense?: boolean; depth?: number }): Element => {
  const { container } = renderWithTheme(
    <ul>
      <RoomRow
        name="Weekly sync"
        sender="René Cordier"
        preview="is there a recording of the meeting?"
        time="10:34"
        unreadCount={0}
        hasMention={false}
        isSelected={false}
        onOpen={() => undefined}
        unreadLabel="No unread messages"
        {...props}
      />
    </ul>
  )
  const row = container.querySelector('li')
  if (!row) throw new Error('no row rendered')
  return row
}

describe('RoomRow, off-screen skipping', () => {
  it.each([
    ['an airy row', {}, '56px'],
    ['a compact row', { isDense: true }, '44px'],
    ['a room of a space', { depth: 1 }, '44px']
  ])(
    '%s is skipped off screen at %s outside an affected WebKit',
    (_n, props, px) => {
      expect(skippingOf(rowOf(props), CHROMIUM)).toMatchObject({
        contentVisibility: 'auto',
        containIntrinsicSize: `auto ${px}`
      })
    }
  )

  it('is drawn whole, never skipped, in an affected WebKit', () => {
    expect(skippingOf(rowOf({}), SAFARI_18_3).contentVisibility).toBe('visible')
  })

  it('names the affected WebKit by CSS alone, with one @supports rule', () => {
    expect(skippingOf(rowOf({}), CHROMIUM).supportsConditions).toEqual([
      '(font: -apple-system-body) and (content-visibility: auto) and (not (anchor-name: --a))'
    ])
  })

  it('keeps layout, style and paint containment of the row in an affected WebKit', () => {
    expect(containKeywords(skippingOf(rowOf({}), SAFARI_18_3).contain)).toEqual(
      ['layout', 'paint', 'style']
    )
  })

  it('declares no containment of its own of the row elsewhere', () => {
    expect(skippingOf(rowOf({}), CHROMIUM).contain).toBe('')
  })

  it('declares no containment in a WebKit that knows no content-visibility', () => {
    expect(skippingOf(rowOf({}), SAFARI_17).contain).toBe('')
  })

  it('keeps the skipping in a WebKit that knows anchor-name', () => {
    expect(skippingOf(rowOf({}), SAFARI_26)).toMatchObject({
      contentVisibility: 'auto',
      contain: ''
    })
  })
})
