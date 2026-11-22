/** @jest-environment jsdom */
import { keepCameraChoice, readCameraChoice } from './preCallCameraChoice'

/*
 * Need of 2026-11-22 (product owner): the camera switch of the screen before
 * a call opens as the previous meeting left it, kept by the browser. The
 * screen itself is in CallEntry.preCall.spec.tsx; here, what the browser
 * keeps: the key `twake-chat:pre-call-camera`, `"on"` or `"off"`; anything
 * else, or no storage at all, reads as nothing kept, which is the camera on.
 */
const KEY = 'twake-chat:pre-call-camera'
const spies: jest.SpyInstance[] = []

/** A private window: the storage refuses every read and every write. */
function storageIsRefused(): void {
  const refuse = (): never => {
    throw new DOMException('The operation is insecure.', 'SecurityError')
  }
  spies.push(
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse),
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse)
  )
}

beforeEach(() => {
  localStorage.clear()
})
afterEach(() => {
  // `resetMocks` empties a spy, it does not give the storage back
  for (const spy of spies.splice(0)) spy.mockRestore()
})

describe('the camera choice kept for the screen before a call', () => {
  it('nothing kept: the camera is on', () => {
    expect(readCameraChoice()).toBe(true)
  })

  it('a camera kept off reads off, under the agreed key and word', () => {
    keepCameraChoice(false)

    expect(localStorage.getItem(KEY)).toBe('off')
    expect(readCameraChoice()).toBe(false)
  })

  it('a camera kept on reads on, under the agreed key and word', () => {
    keepCameraChoice(true)

    expect(localStorage.getItem(KEY)).toBe('on')
    expect(readCameraChoice()).toBe(true)
  })

  it('the last choice kept wins', () => {
    keepCameraChoice(false)
    keepCameraChoice(true)
    expect(readCameraChoice()).toBe(true)

    keepCameraChoice(false)
    expect(readCameraChoice()).toBe(false)
  })

  it('reads what another page of the browser kept', () => {
    localStorage.setItem(KEY, 'off')
    expect(readCameraChoice()).toBe(false)

    localStorage.setItem(KEY, 'on')
    expect(readCameraChoice()).toBe(true)
  })

  it.each([
    ['garbage'],
    ['false'],
    ['true'],
    ['0'],
    [''],
    ['OFF'],
    [' off'],
    ['null'],
    ['{"isOn":false}']
  ])('a kept value that means nothing (%p) reads as nothing kept', stored => {
    localStorage.setItem(KEY, stored)

    expect(readCameraChoice()).toBe(true)
  })

  it('no storage (private window): reads the camera on and throws nothing', () => {
    storageIsRefused()
    expect(() => localStorage.getItem('any')).toThrow()

    expect(readCameraChoice()).toBe(true)
  })

  it('no storage (private window): keeping the choice throws nothing', () => {
    storageIsRefused()
    expect(() => {
      localStorage.setItem('any', 'value')
    }).toThrow()

    expect(() => {
      keepCameraChoice(false)
    }).not.toThrow()
    expect(() => {
      keepCameraChoice(true)
    }).not.toThrow()
  })
})
