/** @jest-environment jsdom */
import { controlFrames, type Frames } from '@/test/animationFrames'

import { keepPageAboveKeyboard } from './teamsKeyboard'

const FULL = 759
const ABOVE_KEYBOARD = 363

type Viewport = EventTarget & { height: number; scale: number }

const page = document.documentElement
const scrollTo = jest.fn()
const scrollIntoView = jest.fn()
let frames: Frames

function setViewport(value: Viewport | null): void {
  Object.defineProperty(window, 'visualViewport', { value, configurable: true })
}

function startPage(): Viewport {
  const viewport = Object.assign(new EventTarget(), { height: FULL, scale: 1 })
  setViewport(viewport)
  keepPageAboveKeyboard()
  return viewport
}

function announce(viewport: Viewport, type: 'resize' | 'scroll'): void {
  viewport.dispatchEvent(new Event(type))
  frames.run()
}

function change(viewport: Viewport, to: Partial<Viewport>): void {
  Object.assign(viewport, to)
  announce(viewport, 'resize')
}

function focusFieldIn(parent: HTMLElement): HTMLElement {
  const field = document.createElement('input')
  parent.append(field)
  field.focus()
  return field
}

beforeEach(() => {
  frames = controlFrames()
  Object.defineProperty(page, 'clientHeight', {
    value: FULL,
    configurable: true
  })
  window.scrollTo = scrollTo
  scrollTo.mockClear()
  Element.prototype.scrollIntoView = scrollIntoView
  scrollIntoView.mockClear()
})

afterEach(() => {
  frames.restore()
  document.body.replaceChildren()
  page.removeAttribute('style')
  page.removeAttribute('data-keyboard-open')
  Reflect.deleteProperty(window, 'visualViewport')
  Reflect.deleteProperty(page, 'clientHeight')
})

describe('keepPageAboveKeyboard', () => {
  it('gives the page the height that the keyboard leaves, over the class that fills the screen', () => {
    change(startPage(), { height: ABOVE_KEYBOARD })

    expect(page.style.height).toBe('363px')
    expect(page.style.getPropertyPriority('height')).toBe('important')
    expect(page.hasAttribute('data-keyboard-open')).toBe(true)
  })

  it('brings back the top of the page, which iOS slid out of the tab', () => {
    const viewport = startPage()

    change(viewport, { height: ABOVE_KEYBOARD })
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0)

    scrollTo.mockClear()
    announce(viewport, 'scroll')
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0)
  })

  it('waits for the scroll events of the frame, which a shorter chat would take for its reader going up', () => {
    const viewport = startPage()

    viewport.height = ABOVE_KEYBOARD
    viewport.dispatchEvent(new Event('resize'))
    expect(page.style.height).toBe('')

    frames.run()
    expect(page.style.height).toBe('363px')
  })

  it('keeps the field in sight, in a panel that has just become shorter', () => {
    const viewport = startPage()
    const field = focusFieldIn(document.body)

    change(viewport, { height: ABOVE_KEYBOARD })

    expect(scrollIntoView.mock.contexts).toEqual([field])
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
  })

  it('leaves a dialog to iOS, which slides it up to its last button', () => {
    const viewport = startPage()
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    document.body.append(dialog)
    focusFieldIn(dialog)

    change(viewport, { height: ABOVE_KEYBOARD })

    expect(page.style.height).toBe('')
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('gives the page its height back once the keyboard closes', () => {
    const viewport = startPage()

    change(viewport, { height: ABOVE_KEYBOARD })
    change(viewport, { height: FULL })

    expect(page.style.height).toBe('')
    expect(page.hasAttribute('data-keyboard-open')).toBe(false)
  })

  it.each([
    ['a bar of the browser', { height: FULL - 60 }],
    ['a zoom', { height: FULL / 2, scale: 2 }]
  ])('leaves the page alone for %s', (_name, to) => {
    change(startPage(), to)

    expect(page.style.height).toBe('')
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('does nothing without a visual viewport', () => {
    setViewport(null)

    expect(keepPageAboveKeyboard).not.toThrow()
  })
})
