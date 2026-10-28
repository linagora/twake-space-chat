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
