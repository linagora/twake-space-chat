import { createRageDetector } from './analyticsCapture'

/*
 * Need of 2026-11-25 (Clément, docs/analytics-plan.md « What confuses
 * people? »): rage clicks, the same control clicked again and again because
 * it seems to do nothing. A burst is the clicks on one control within 1 s of
 * its first click; it is told once, when it ends, from 3 clicks up.
 */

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

    // Past 1 s of the first click: the burst of two ends, untold
    expect(rage.click('send', VIEW, 1001)).toBeNull()
    rage.click('send', VIEW, 1100)
    rage.click('send', VIEW, 1200)

    expect(rage.flush()).toEqual({ target: 'send', view: VIEW, count: 3 })
  })

  it('keeps a click at exactly 1 s after the first one in the burst', () => {
    // Decision of 2026-11-25: within 1 s means up to 1000 ms included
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
    // 1150 is within 1 s of the click at 600, not of the first one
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
