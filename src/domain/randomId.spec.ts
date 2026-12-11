import { randomId } from './randomId'

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('randomId', () => {
  const original = Object.getOwnPropertyDescriptor(crypto, 'randomUUID')

  afterEach(() => {
    if (original) Object.defineProperty(crypto, 'randomUUID', original)
    else Reflect.deleteProperty(crypto, 'randomUUID')
  })

  it('gives a UUID v4 where crypto.randomUUID is missing (Safari before 15.4)', () => {
    Object.defineProperty(crypto, 'randomUUID', {
      value: undefined,
      configurable: true,
      writable: true
    })

    expect(randomId()).toMatch(UUID_V4)
  })

  it('gives a different id on each call', () => {
    expect(randomId()).not.toBe(randomId())
  })
})
