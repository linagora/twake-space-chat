import {
  SEND_SENT_MEASURE,
  SEND_SHOWN_MEASURE,
  markSendSent,
  markSendShown,
  markSendSubmitted
} from './sendTiming'

const measured = (name: string): number =>
  performance.getEntriesByName(name, 'measure').length

describe('sendTiming', () => {
  beforeEach(() => {
    performance.clearMeasures()
  })

  it('measures the bubble shown, then sent, once per message', () => {
    markSendSubmitted()
    markSendShown()
    markSendShown()
    markSendSent()
    markSendSent()
    expect(measured(SEND_SHOWN_MEASURE)).toBe(1)
    expect(measured(SEND_SENT_MEASURE)).toBe(1)
  })

  it('waits for the bubble before measuring it sent', () => {
    markSendSubmitted()
    markSendSent()
    expect(measured(SEND_SENT_MEASURE)).toBe(0)
    markSendShown()
    markSendSent()
    expect(measured(SEND_SENT_MEASURE)).toBe(1)
  })

  it('measures nothing without a message sent from the composer', () => {
    markSendShown()
    markSendSent()
    expect(measured(SEND_SHOWN_MEASURE)).toBe(0)
  })
})
