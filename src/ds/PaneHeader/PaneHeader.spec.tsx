/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'
import { createPortal } from 'react-dom'

import { isolatesText } from '@/test/isolatesText'
import { renderWithTheme } from '@/test/renderWithTheme'

import { PaneHeader } from './PaneHeader'

describe('PaneHeader', () => {
  it('keeps a hidden title to one pixel: it never widens what scrolls', () => {
    renderWithTheme(<PaneHeader title="Room info" isTitleHidden />)

    // The heading sits in a row of marks, in the box that hides them
    const box = screen.getByRole('heading', { name: 'Room info' }).parentElement
      ?.parentElement
    expect(box && getComputedStyle(box).width).toBe('1px')
  })
})

// Emil skills audit (break-ui, report E #5), asked by Clément, 2026-11-09:
// the name of a room in Arabic, cut by the ellipsis, loses its end, never
// its start (D632).
describe('PaneHeader, a title written right to left', () => {
  it('takes its direction from its words', () => {
    const name = 'نور الهدى عبد الرحمن — فريق المبيعات'
    renderWithTheme(<PaneHeader title={name} />)

    expect(screen.getByRole('heading', { name })).toBeTruthy()
    expect(isolatesText(name)).toBe(true)
  })
})

// Feedback 2026-11-19: a folded thread window opens from its whole bar. It is
// opt-in (`isBarClickable`): the header of a room also has `onTitleClick`
// (Group info) and must not toggle on a press beside its title.
describe('PaneHeader, a press on its bar', () => {
  it('does not call onTitleClick from the empty part without isBarClickable', () => {
    const onTitleClick = jest.fn()
    renderWithTheme(<PaneHeader title="Room" onTitleClick={onTitleClick} />)

    fireEvent.click(screen.getByTestId('pane-header'))

    expect(onTitleClick).not.toHaveBeenCalled()
  })

  it('calls onTitleClick once from the empty part with isBarClickable', () => {
    const onTitleClick = jest.fn()
    renderWithTheme(
      <PaneHeader title="Room" onTitleClick={onTitleClick} isBarClickable />
    )

    fireEvent.click(screen.getByTestId('pane-header'))

    expect(onTitleClick).toHaveBeenCalledTimes(1)
  })

  it('ignores a press whose target is outside the header (a portal, as the menu backdrop)', () => {
    const onTitleClick = jest.fn()
    renderWithTheme(
      <PaneHeader
        title="Room"
        onTitleClick={onTitleClick}
        isBarClickable
        actions={createPortal(<div data-testid="backdrop" />, document.body)}
      />
    )

    fireEvent.click(screen.getByTestId('backdrop'))

    expect(onTitleClick).not.toHaveBeenCalled()
  })

  it('keeps the action buttons to their own action', () => {
    const onTitleClick = jest.fn()
    const onAction = jest.fn()
    renderWithTheme(
      <PaneHeader
        title="Room"
        onTitleClick={onTitleClick}
        isBarClickable
        actions={
          <button type="button" onClick={onAction}>
            Close
          </button>
        }
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(onAction).toHaveBeenCalledTimes(1)
    expect(onTitleClick).not.toHaveBeenCalled()
  })
})

// Clément, 2026-12-09: the header floats over the messages (D910); behind its
// title they stay visible everywhere else, so the title zone (avatar, name,
// subtitle) has a solid rounded background, as the pill of the actions has.
describe('PaneHeader floating over the messages, its title zone', () => {
  /** The nearest ancestor of the heading, up to the bar, that paints a background. */
  function titleBackground(): CSSStyleDeclaration | undefined {
    const bar = screen.getByTestId('pane-header')
    let node = screen.getByRole('heading', {
      name: 'Design team'
    }).parentElement
    while (node && node !== bar) {
      const style = getComputedStyle(node)
      if (
        !['', 'transparent', 'rgba(0, 0, 0, 0)'].includes(style.backgroundColor)
      )
        return style
      node = node.parentElement
    }
    return undefined
  }

  const radius = (style: CSSStyleDeclaration): number =>
    Number.parseFloat(style.borderTopLeftRadius)

  it('draws the avatar, name and subtitle on the paper of the theme', () => {
    renderWithTheme(
      <PaneHeader
        title="Design team"
        subtitle="12 members"
        avatar={<span>AV</span>}
        isTransparent
      />
    )

    expect(titleBackground()?.backgroundColor).toContain(
      '--twake-palette-background-paper'
    )
  })

  it('rounds that background like a pill', () => {
    renderWithTheme(
      <PaneHeader title="Design team" subtitle="12 members" isTransparent />
    )

    const style = titleBackground()
    expect(style && radius(style)).toBeGreaterThanOrEqual(20)
  })

  it('does so too when the title opens the info of the room', () => {
    renderWithTheme(
      <PaneHeader
        title="Design team"
        isTransparent
        onTitleClick={jest.fn()}
        titleActionLabel="Room info"
      />
    )

    const style = titleBackground()
    expect(style?.backgroundColor).toContain('--twake-palette-background-paper')
    expect(style && radius(style)).toBeGreaterThanOrEqual(20)
  })

  it('changes nothing without isTransparent: the bar alone has its background', () => {
    renderWithTheme(<PaneHeader title="Design team" subtitle="12 members" />)

    expect(titleBackground()).toBeUndefined()
  })
})
