/** @jest-environment jsdom */
import {
  createVisibleClock,
  inputOf,
  resolveClickTarget,
  viewOf
} from './analyticsCapture'

describe('resolveClickTarget', () => {
  it('gives the nearest test id and the role, never the text', () => {
    document.body.innerHTML =
      '<div data-testid="menu"><button data-testid="send" aria-label="Secret"><span id="in">Hello</span></button></div>'
    const result = resolveClickTarget(document.getElementById('in'))
    expect(result).toEqual({ target: 'send', role: 'button' })
  })

  it('is unknown without a test id, and refuses an id-like one', () => {
    document.body.innerHTML =
      '<a id="a" href="/rooms/!x:y">x</a><button id="b" data-testid="!room:hs">y</button>'
    expect(resolveClickTarget(document.getElementById('a'))).toEqual({
      target: 'unknown',
      role: 'link'
    })
    expect(resolveClickTarget(document.getElementById('b'))?.target).toBe(
      'unknown'
    )
  })

  // Need of 2026-11-09: the ids the screens give from their enums (camelCase,
  // underscore) are kept, while one shaped as a Matrix id still is not
  it('keeps a camelCase or underscored id, never a Matrix id', () => {
    document.body.innerHTML =
      '<button id="m" data-testid="rule-mentionsOfMe"></button>' +
      '<input id="h" type="checkbox" data-testid="toggle-high_contrast">' +
      '<button id="r" data-testid="!room:hs"></button>' +
      '<button id="u" data-testid="@user:hs"></button>'
    const targetOf = (id: string): string | undefined =>
      resolveClickTarget(document.getElementById(id))?.target
    expect(targetOf('m')).toBe('rule-mentionsOfMe')
    expect(targetOf('h')).toBe('toggle-high_contrast')
    expect(targetOf('r')).toBe('unknown')
    expect(targetOf('u')).toBe('unknown')
  })

  it('ignores a click outside interactive elements', () => {
    document.body.innerHTML = '<p id="p">text</p>'
    expect(resolveClickTarget(document.getElementById('p'))).toBeNull()
  })

  it('reads an explicit role', () => {
    document.body.innerHTML = '<div id="d" role="tab" data-testid="t"></div>'
    expect(resolveClickTarget(document.getElementById('d'))?.role).toBe('tab')
  })

  it('reports a field as a textbox, never its value', () => {
    document.body.innerHTML =
      '<input id="i" data-testid="search" value="secret"><input id="c" type="checkbox" data-testid="c">'
    expect(resolveClickTarget(document.getElementById('i'))).toEqual({
      target: 'search',
      role: 'textbox'
    })
    expect(resolveClickTarget(document.getElementById('c'))?.role).toBe(
      'checkbox'
    )
  })

  it.each([
    ['a text area', '<textarea id="f" data-testid="f"></textarea>'],
    [
      'an editable area',
      '<div id="f" contenteditable="true" data-testid="f"></div>'
    ],
    ['a search box', '<div id="f" role="searchbox" data-testid="f"></div>'],
    ['a combo box', '<div id="f" role="combobox" data-testid="f"></div>']
  ])('reports %s as a textbox', (_, html) => {
    document.body.innerHTML = html
    expect(resolveClickTarget(document.getElementById('f'))).toEqual({
      target: 'f',
      role: 'textbox'
    })
  })

  it('ignores a click that reached no element', () => {
    document.body.innerHTML = '<button id="b" data-testid="b">text</button>'
    expect(resolveClickTarget(null)).toBeNull()
    expect(
      resolveClickTarget(document.getElementById('b')?.firstChild ?? null)
    ).toBeNull()
  })

  // D111: the dialogs render on the overlay of Twake Space, another window
  it('reads a button of another document', () => {
    const frame = document.createElement('iframe')
    document.body.replaceChildren(frame)
    const other = frame.contentDocument
    if (!other) throw new Error('the frame has no document')
    other.body.innerHTML = '<button id="o" data-testid="overlay-ok"></button>'
    expect(resolveClickTarget(other.getElementById('o'))).toEqual({
      target: 'overlay-ok',
      role: 'button'
    })
  })

  it.each(['radio', 'menuitemradio'])(
    'reports a %s already chosen as chosen again',
    role => {
      document.body.innerHTML = `<div id="r" role="${role}" aria-checked="true" data-testid="r"></div>`
      expect(resolveClickTarget(document.getElementById('r'))).toEqual({
        target: 'r',
        role,
        checked: true
      })
    }
  )
})

describe('inputOf', () => {
  it('tells touch, pointer and keyboard', () => {
    const click = (init: Record<string, unknown>): MouseEvent => {
      const event = new MouseEvent('click')
      for (const [key, value] of Object.entries(init)) {
        Object.defineProperty(event, key, { value })
      }
      return event
    }
    expect(inputOf(click({ pointerType: 'touch' }))).toBe('touch')
    expect(inputOf(click({ pointerType: 'mouse', detail: 1 }))).toBe('pointer')
    expect(inputOf(click({ pointerType: '' }))).toBe('keyboard')
  })

  // A browser that sends a bare MouseEvent: the click count tells them apart
  it('without a pointer type, tells keyboard from pointer by the click count', () => {
    expect(inputOf(new MouseEvent('click', { detail: 0 }))).toBe('keyboard')
    expect(inputOf(new MouseEvent('click', { detail: 1 }))).toBe('pointer')
  })
})

describe('createVisibleClock', () => {
  it('counts visible time only', () => {
    let t = 0
    const clock = createVisibleClock(() => t, true)
    t = 100
    clock.setVisible(false)
    t = 5000
    clock.setVisible(true)
    t = 5050
    expect(clock.take()).toBe(150)
    t = 5100
    expect(clock.take()).toBe(50)
  })

  it('counts nothing while hidden from the start', () => {
    let t = 0
    const clock = createVisibleClock(() => t, false)
    t = 1000
    expect(clock.take()).toBe(0)
  })
})

describe('viewOf', () => {
  it.each([
    ['/', '/'],
    ['/rooms/!a:hs', '/rooms/:roomId'],
    ['/rooms/!a:hs/contacts', '/rooms/:roomId'],
    ['/embed/rooms/!a:hs', '/embed/rooms/:roomId'],
    ['/settings', '/settings'],
    ['/settings/privacy', '/settings/:section'],
    ['/new', '/new'],
    ['/new/space', '/new/:kind'],
    ['/folders/edit/work', '/folders/edit/:name'],
    ['/contacts', '/contacts'],
    ['/nowhere', '*']
  ])('reports %s as %s', (path, view) => {
    expect(viewOf(path)).toBe(view)
  })
})
