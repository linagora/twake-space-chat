import { createRageDetector } from './analyticsCapture'

const VIEW = '/rooms/:roomId'

describe('rage clicks', () => {
  it('tells three quick clicks on one control once the burst ends', () => {
    const rage = createRageDetector()

    expect(rage.click('send', VIEW, 0)).toBeNull()
    expect(rage.click('send', VIEW, 200)).toBeNull()
    expect(rage.click('send', VIEW, 400)).toBeNull()

    expect(rage.flush()).toEqual({ target: 'send', view: VIEW, count: 3 })
  })

  it('tells nothing of two clicks', () => {
    const rage = createRageDetector()
    rage.click('send', VIEW, 0)
    rage.click('send', VIEW, 200)

    expect(rage.flush()).toBeNull()
  })

  it('ends the burst on a click on another control, and tells it then', () => {
    const rage = createRageDetector()
    rage.click('send', VIEW, 0)
    rage.click('send', VIEW, 100)
    rage.click('send', VIEW, 200)
    rage.click('send', VIEW, 300)

    expect(rage.click('emoji', VIEW, 350)).toEqual({
      target: 'send',
      view: VIEW,
      count: 4
    })
  })

  it('counts a click more than 1 s after the first one in a new burst', () => {
    const rage = createRageDetector()
    rage.click('send', VIEW, 0)
    rage.click('send', VIEW, 500)

    expect(rage.click('send', VIEW, 1001)).toBeNull()
    rage.click('send', VIEW, 1100)
    rage.click('send', VIEW, 1200)

    expect(rage.flush()).toEqual({ target: 'send', view: VIEW, count: 3 })
  })

  it('keeps a click at exactly 1 s after the first one in the burst', () => {
    const rage = createRageDetector()
    rage.click('send', VIEW, 0)
    rage.click('send', VIEW, 500)
    rage.click('send', VIEW, 1000)

    expect(rage.flush()).toEqual({ target: 'send', view: VIEW, count: 3 })
  })

  it('counts from the first click, not from the last one', () => {
    const rage = createRageDetector()
    rage.click('send', VIEW, 0)
    rage.click('send', VIEW, 600)
    rage.click('send', VIEW, 1150)

    expect(rage.flush()).toBeNull()
  })

  it('tells a burst once', () => {
    const rage = createRageDetector()
    rage.click('send', VIEW, 0)
    rage.click('send', VIEW, 100)
    rage.click('send', VIEW, 200)
    rage.flush()

    expect(rage.flush()).toBeNull()
  })

  it('never counts the clicks on a control without a static id', () => {
    const rage = createRageDetector()
    rage.click('unknown', VIEW, 0)
    rage.click('unknown', VIEW, 100)
    rage.click('unknown', VIEW, 200)

    expect(rage.flush()).toBeNull()
  })

  it('tells the view of the first click', () => {
    const rage = createRageDetector()
    rage.click('back', VIEW, 0)
    rage.click('back', VIEW, 100)
    rage.click('back', '/', 200)

    expect(rage.flush()).toEqual({ target: 'back', view: VIEW, count: 3 })
  })
})
