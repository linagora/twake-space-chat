import { makeFetchTransport } from '@sentry/react'

import { makeShrinkingTransport } from './shrinkScreenshots'

jest.mock('@sentry/react', () => ({
  makeFetchTransport: jest.fn()
}))

type Transport = ReturnType<typeof makeFetchTransport>
type Send = Transport['send']
type Flush = Transport['flush']

const inner = {
  send: jest.fn<ReturnType<Send>, Parameters<Send>>(),
  flush: jest.fn<ReturnType<Flush>, Parameters<Flush>>()
}

beforeEach(() => {
  inner.send.mockReset().mockResolvedValue({ statusCode: 200 })
  inner.flush.mockReset().mockResolvedValue(true)
  jest.mocked(makeFetchTransport).mockReturnValue(inner)
})

const options = { url: 'https://sentry.test/api/7/envelope/' } as never
const envelopeHeader = { event_id: 'abc', sent_at: '2026-11-09T10:00:00Z' }
const feedbackItem = [
  { type: 'feedback' },
  { contexts: { feedback: { message: 'Le son coupe' } } }
]
const png = new Uint8Array(4096).fill(7)
const jpeg = new Uint8Array([1, 2, 3])
const screenshotItem = (contentType = 'application/png'): unknown[] => [
  {
    type: 'attachment',
    length: png.length,
    filename: 'screenshot.png',
    content_type: contentType
  },
  png
]

function sentEnvelope(): [unknown, unknown[]] {
  return inner.send.mock.calls[0]?.[0] as [unknown, unknown[]]
}

function envelopeWith(...items: unknown[]): never {
  return [envelopeHeader, items] as never
}

describe('makeShrinkingTransport', () => {
  it('sends the screenshot of a feedback as a JPEG with a header that matches it', async () => {
    const shrink = jest.fn().mockResolvedValue(jpeg)
    const transport = makeShrinkingTransport(options, shrink)

    await transport.send(envelopeWith(feedbackItem, screenshotItem()))

    expect(shrink).toHaveBeenCalledWith(png)
    expect(sentEnvelope()[1][1]).toEqual([
      {
        type: 'attachment',
        length: 3,
        filename: 'screenshot.jpg',
        content_type: 'image/jpeg'
      },
      jpeg
    ])
  })

  it('also shrinks a PNG declared as image/png', async () => {
    const shrink = jest.fn().mockResolvedValue(jpeg)
    const transport = makeShrinkingTransport(options, shrink)

    await transport.send(envelopeWith(screenshotItem('image/png')))

    expect(sentEnvelope()[1][0]).toEqual([
      expect.objectContaining({
        filename: 'screenshot.jpg',
        content_type: 'image/jpeg',
        length: 3
      }),
      jpeg
    ])
  })

  it('leaves the feedback itself, the envelope header and other attachments as they were', async () => {
    const shrink = jest.fn().mockResolvedValue(jpeg)
    const log = [
      {
        type: 'attachment',
        length: 5,
        filename: 'log.txt',
        content_type: 'text/plain'
      },
      'hello'
    ]
    const transport = makeShrinkingTransport(options, shrink)

    await transport.send(envelopeWith(feedbackItem, log, screenshotItem()))

    const [header, items] = sentEnvelope()
    expect(header).toEqual(envelopeHeader)
    expect(items[0]).toEqual(feedbackItem)
    expect(items[1]).toEqual(log)
    expect(items).toHaveLength(3)
    expect(shrink).toHaveBeenCalledTimes(1)
  })

  it('sends an envelope without screenshot unchanged', async () => {
    const shrink = jest.fn()
    const transport = makeShrinkingTransport(options, shrink)

    await transport.send(envelopeWith(feedbackItem))

    expect(sentEnvelope()).toEqual([envelopeHeader, [feedbackItem]])
    expect(shrink).not.toHaveBeenCalled()
  })

  it('still sends the original screenshot when it cannot be shrunk', async () => {
    const transport = makeShrinkingTransport(
      options,
      jest.fn().mockResolvedValue(null)
    )

    await transport.send(envelopeWith(feedbackItem, screenshotItem()))

    expect(sentEnvelope()[1]).toEqual([feedbackItem, screenshotItem()])
  })

  it('still sends the feedback with its original screenshot when shrinking fails', async () => {
    const transport = makeShrinkingTransport(
      options,
      jest.fn().mockRejectedValue(new Error('no canvas'))
    )

    await transport.send(envelopeWith(feedbackItem, screenshotItem()))

    expect(inner.send).toHaveBeenCalledTimes(1)
    expect(sentEnvelope()[1]).toEqual([feedbackItem, screenshotItem()])
  })

  it('answers what the server answered, so the form knows it was sent', async () => {
    inner.send.mockResolvedValue({ statusCode: 413 })
    const transport = makeShrinkingTransport(
      options,
      jest.fn().mockResolvedValue(jpeg)
    )

    await expect(
      transport.send(envelopeWith(feedbackItem, screenshotItem()))
    ).resolves.toEqual({ statusCode: 413 })
  })

  it('sends through the fetch transport of Sentry, with its options, and flushes it', async () => {
    const transport = makeShrinkingTransport(options, jest.fn())

    expect(jest.mocked(makeFetchTransport).mock.calls[0]?.[0]).toBe(options)
    await expect(transport.flush(2000)).resolves.toBe(true)
    expect(inner.flush).toHaveBeenCalledWith(2000)
  })

  // The page flushes Sentry before it reloads for a closed keys store
  // (D781). Sentry flushes its transport a timer tick after it handed it the
  // event (`_isClientDoneProcessing`, read in @sentry/core 11.12): by then
  // the report, which has no screenshot, must be with the fetch transport,
  // or the flush would find nothing to wait for and the reload would cut it.
  it('has handed a report without screenshot to the fetch transport by the next tick, before a flush', async () => {
    const transport = makeShrinkingTransport(options, jest.fn())

    void transport.send(envelopeWith(feedbackItem))
    await new Promise(resolve => setTimeout(resolve, 0))
    await transport.flush(2000)

    expect(inner.send).toHaveBeenCalledTimes(1)
    expect(inner.send.mock.invocationCallOrder[0]).toBeLessThan(
      inner.flush.mock.invocationCallOrder[0] ?? 0
    )
  })
})
