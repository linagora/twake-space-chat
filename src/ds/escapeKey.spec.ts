/** @jest-environment jsdom */
// Issue #1351 (Dxxx): one Escape closes one thing, the innermost first. The
// rule of who an Escape belongs to, alone: every case below is a sentence of
// the need, asked of the page as a listener on the page asks it.
import { claimsEscape, isEscapeClaimed, isFreeEscape } from './escapeKey'

afterEach(() => {
  document.body.replaceChildren()
})

/** Puts on the page a chain of nested elements; answers them, outermost first. */
function nest<Layers extends Record<string, string>[]>(
  ...layers: Layers
): { [Layer in keyof Layers]: HTMLElement } {
  let parent: HTMLElement = document.body
  const made = layers.map(attributes => {
    const element = document.createElement('div')
    for (const [name, value] of Object.entries(attributes))
      element.setAttribute(name, value)
    parent.append(element)
    parent = element
    return element
  })
  return made as { [Layer in keyof Layers]: HTMLElement }
}

/**
 * Presses a key on `target` and answers what a listener on the page is told:
 * whether `own` may take it.
 */
function press(
  target: EventTarget,
  own: Element | null = null,
  init: KeyboardEventInit = {},
  before: (event: KeyboardEvent) => void = () => undefined
): boolean {
  let isFree: boolean | undefined
  const ask = (event: KeyboardEvent): void => {
    isFree = isFreeEscape(event, own)
  }
  target.addEventListener('keydown', before as EventListener)
  document.addEventListener('keydown', ask)
  target.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
      ...init
    })
  )
  document.removeEventListener('keydown', ask)
  target.removeEventListener('keydown', before as EventListener)
  if (isFree === undefined) throw new Error('the page never heard the key')
  return isFree
}

// Not typed as the init of a key: `keyCode` is deprecated, and Safari's only
// sign of a composition on that key
const SAFARI_COMPOSITION = { keyCode: 229 }
const field = { 'data-field': '' }
const menu = { role: 'menu' }
const listbox = { role: 'listbox' }
const modal = { role: 'dialog', 'aria-modal': 'true' }
const unmarkedDialog = { role: 'dialog' }
const windowOfThePage = { role: 'dialog', 'aria-modal': 'false' }

describe('an Escape nothing used yet (#1351)', () => {
  it('is free when pressed in a plain part of the page', () => {
    const [target] = nest(field)

    expect(press(target)).toBe(true)
  })

  it('is free when pressed on the page itself, outside any element', () => {
    expect(press(document)).toBe(true)
  })

  it.each([['Enter'], ['a'], ['F6']])(
    'is not free when the key is %s, not Escape',
    key => {
      const [target] = nest(field)

      expect(press(target, null, { key })).toBe(false)
    }
  )

  it('is not free once a field used it (suggestions, a correction)', () => {
    const [target] = nest(field)

    expect(
      press(target, null, {}, event => {
        event.preventDefault()
      })
    ).toBe(false)
  })

  it('is not free while an IME composes: that Escape drops the candidates', () => {
    const [target] = nest(field)

    expect(press(target, null, { isComposing: true })).toBe(false)
  })

  // WebKit bug 165004: Safari says `isComposing` false on that key
  it('is not free on the key of a composition as Safari reports it (keyCode 229)', () => {
    const [target] = nest(field)

    expect(press(target, null, SAFARI_COMPOSITION)).toBe(false)
  })
})

describe('an Escape pressed inside a layer over the page', () => {
  it.each([
    ['a menu', menu],
    ['a list of choices', listbox],
    ['a modal dialog', modal],
    ['a dialog that does not say whether it is modal', unmarkedDialog]
  ])('belongs to %s, not to what is behind it', (_name, layer) => {
    const [, target] = nest(layer, field)

    expect(press(target)).toBe(false)
  })

  it('belongs to the layer when pressed on the layer itself', () => {
    const [target] = nest(modal)

    expect(press(target)).toBe(false)
  })

  it('belongs to the layer whatever else would close: another element too', () => {
    const [other] = nest(field)
    const [, target] = nest(menu, field)

    expect(press(target, other)).toBe(false)
  })
})

describe('an Escape pressed inside the element that would close', () => {
  it('is free for a pane that is itself a modal dialog (the side pane on a phone)', () => {
    const [own, target] = nest(modal, field)

    expect(press(target, own)).toBe(true)
  })

  it('is free when pressed on that element itself', () => {
    const [own] = nest(modal)

    expect(press(own, own)).toBe(true)
  })

  it.each([
    ['a menu', menu],
    ['a list of choices', listbox],
    ['a dialog', modal]
  ])('still belongs to %s opened inside it', (_name, layer) => {
    const [own, , target] = nest(modal, layer, field)

    expect(press(target, own)).toBe(false)
  })
})

describe('an Escape pressed inside a window that is part of the page (a thread window)', () => {
  it('is free: what floats beside the window still closes from there', () => {
    const [, target] = nest(windowOfThePage, field)

    expect(press(target)).toBe(true)
  })

  it('is free for the window itself', () => {
    const [own, target] = nest(windowOfThePage, field)

    expect(press(target, own)).toBe(true)
  })

  it.each([
    ['a menu', menu],
    ['a list of choices', listbox],
    ['a modal dialog', modal]
  ])('belongs to %s opened inside the window', (_name, layer) => {
    const [own, , target] = nest(windowOfThePage, layer, field)

    expect(press(target, own)).toBe(false)
    expect(press(target)).toBe(false)
  })

  it('belongs to the modal dialog the window sits in', () => {
    const [, , target] = nest(modal, windowOfThePage, field)

    expect(press(target)).toBe(false)
  })
})

describe('an element that closes on the next Escape by itself', () => {
  it('is not there on a page where nothing claims the key', () => {
    nest(modal, field)

    expect(isEscapeClaimed()).toBe(false)
  })

  it('is seen wherever it is on the page', () => {
    nest(field, { ...field, ...claimsEscape })

    expect(isEscapeClaimed()).toBe(true)
  })

  it('is no longer seen once it left the page', () => {
    const [claiming] = nest(claimsEscape)
    expect(isEscapeClaimed()).toBe(true)

    claiming.remove()

    expect(isEscapeClaimed()).toBe(false)
  })
})
