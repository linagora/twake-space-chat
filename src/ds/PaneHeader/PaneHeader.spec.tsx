/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'
import { createPortal } from 'react-dom'

import { isolatesText } from '@/test/isolatesText'
import { renderWithTheme } from '@/test/renderWithTheme'

import { PaneHeader } from './PaneHeader'

describe('PaneHeader', () => {
  it('keeps a hidden title to one pixel: it never widens what scrolls', () => {
    renderWithTheme(<PaneHeader title="Room info" isTitleHidden />)

    const box = screen.getByRole('heading', { name: 'Room info' }).parentElement
      ?.parentElement
    expect(box && getComputedStyle(box).width).toBe('1px')
  })
})

describe('PaneHeader, a title written right to left', () => {
  it('takes its direction from its words', () => {
    const name = 'نور الهدى عبد الرحمن — فريق المبيعات'
    renderWithTheme(<PaneHeader title={name} />)

    expect(screen.getByRole('heading', { name })).toBeTruthy()
    expect(isolatesText(name)).toBe(true)
  })
})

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

describe('PaneHeader floating over the messages, its title zone', () => {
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

describe('PaneHeader floating over the messages, no blur veil of its own', () => {
  it('has no title-blur veil, transparent or not', () => {
    const { unmount } = renderWithTheme(
      <PaneHeader title="Design team" subtitle="12 members" isTransparent />
    )
    expect(screen.queryByTestId('title-blur')).toBeNull()
    unmount()
    renderWithTheme(<PaneHeader title="Design team" subtitle="12 members" />)
    expect(screen.queryByTestId('title-blur')).toBeNull()
  })
})
