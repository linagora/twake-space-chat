/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'
import { createPortal } from 'react-dom'

import { emittedCss } from '@/test/emittedCss'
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

// Clément, 2026-12-09 (« like WhatsApp »): the header floats over a band that
// blurs the messages (FloatingTop); its title zone has no background of its
// own, no pill: the text stays readable through a text shadow.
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

  /** The text shadow of the heading, or of the nearest zone above it, up to the bar. */
  function titleShadow(): string {
    const bar = screen.getByTestId('pane-header')
    let node: HTMLElement | null = screen.getByRole('heading', {
      name: 'Design team'
    })
    while (node && node !== bar) {
      const shadow = getComputedStyle(node).getPropertyValue('text-shadow')
      if (shadow && shadow !== 'none') return shadow
      node = node.parentElement
    }
    return ''
  }

  it('has no background behind the avatar, name and subtitle', () => {
    renderWithTheme(
      <PaneHeader
        title="Design team"
        subtitle="12 members"
        avatar={<span>AV</span>}
        isTransparent
      />
    )

    expect(titleBackground()).toBeUndefined()
  })

  it('has none either when the title opens the info of the room', () => {
    renderWithTheme(
      <PaneHeader
        title="Design team"
        isTransparent
        onTitleClick={jest.fn()}
        titleActionLabel="Room info"
      />
    )

    expect(titleBackground()).toBeUndefined()
  })

  it('keeps the title readable over the blurred messages with a text shadow', () => {
    renderWithTheme(
      <PaneHeader title="Design team" subtitle="12 members" isTransparent />
    )

    expect(titleShadow()).not.toBe('')
  })

  it('changes nothing without isTransparent: the bar alone has its background', () => {
    renderWithTheme(<PaneHeader title="Design team" subtitle="12 members" />)

    expect(titleBackground()).toBeUndefined()
    expect(titleShadow()).toBe('')
  })
})

// Clément, 2026-12-09 23:19: the blur covers the zone of the room name alone
// (avatar, name, subtitle), and fades out softly on every side.
describe('PaneHeader floating over the messages, the blur behind its title', () => {
  const css = (element: HTMLElement): string => emittedCss(element)

  it('has one blur veil inside the title zone, aria-hidden and out of the way of the pointer', () => {
    renderWithTheme(
      <PaneHeader
        title="Design team"
        subtitle="12 members"
        avatar={<span>AV</span>}
        isTransparent
      />
    )

    const veils = screen.getAllByTestId('title-blur')
    expect(veils).toHaveLength(1)
    const veil = veils[0]
    if (!veil) throw new Error('title-blur veil missing')
    expect(veil.getAttribute('aria-hidden')).toBe('true')
    expect(getComputedStyle(veil).pointerEvents).toBe('none')
    expect(getComputedStyle(veil).position).toBe('absolute')
  })

  it('blurs what is behind it and fades out on every edge (radial mask ending transparent)', () => {
    renderWithTheme(
      <PaneHeader title="Design team" subtitle="12 members" isTransparent />
    )

    const emitted = css(screen.getByTestId('title-blur'))
    expect(emitted).toMatch(/(?:-webkit-)?backdrop-filter\s*:[^;}]*blur\(/)
    const mask = /mask-image\s*:\s*([^;}]+(?:\([^)]*\)[^;}]*)*)/.exec(emitted)
    expect(mask?.[1]).toContain('radial-gradient(closest-side')
    expect(mask?.[1]).toContain('transparent')
  })

  it('is not full width: it lives in the title zone, not in the bar nor in the actions', () => {
    renderWithTheme(
      <PaneHeader
        title="Design team"
        subtitle="12 members"
        isTransparent
        actions={<button type="button">Search</button>}
      />
    )

    const bar = screen.getByTestId('pane-header')
    const veil = screen.getByTestId('title-blur')
    const heading = screen.getByRole('heading', { name: 'Design team' })
    expect(veil.parentElement).not.toBe(bar)
    expect(veil.parentElement?.contains(heading)).toBe(true)
    expect(
      veil.parentElement?.contains(
        screen.getByRole('button', { name: 'Search' })
      )
    ).toBe(false)
  })

  it('is absent without isTransparent', () => {
    renderWithTheme(<PaneHeader title="Design team" subtitle="12 members" />)

    expect(screen.queryByTestId('title-blur')).toBeNull()
  })
})
