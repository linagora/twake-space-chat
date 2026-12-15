import { makeFetchTransport } from '@sentry/react'

import { ignoreExpected } from '@/domain/expected'

import { encodeJpeg } from './jpegEncoder'

type Shrink = (png: Uint8Array) => Promise<Uint8Array | null>
type Transport = ReturnType<typeof makeFetchTransport>
type Options = Parameters<typeof makeFetchTransport>[0]
type Envelope = Parameters<Transport['send']>[0]
type Item = Envelope[1][number]

const PNG_TYPES = ['application/png', 'image/png']

async function shrinkItem(item: Item, shrink: Shrink): Promise<Item> {
  const [header, payload] = item
  const isPng =
    header.type === 'attachment' &&
    PNG_TYPES.includes(String(header.content_type)) &&
    payload instanceof Uint8Array
  if (!isPng) return item
  try {
    const jpeg = await shrink(payload)
    if (!jpeg) return item
    const filename = header.filename.replace(/\.png$/i, '.jpg')
    return [
      { ...header, filename, content_type: 'image/jpeg', length: jpeg.length },
      jpeg
    ] as Item
  } catch (error) {
    ignoreExpected(
      error,
      'a screenshot that cannot be shrunk goes out as it is'
    )
    return item
  }
}

/**
 * The fetch transport of Sentry, sending the PNG screenshot of a feedback as a
 * JPEG: the PNG of a call is too heavy to upload.
 */
export function makeShrinkingTransport(
  options: Options,
  shrink: Shrink = encodeJpeg
): Transport {
  const inner = makeFetchTransport(options)
  return {
    send: async envelope => {
      const items = await Promise.all(
        envelope[1].map(item => shrinkItem(item, shrink))
      )
      return inner.send([envelope[0], items] as Envelope)
    },
    flush: timeout => inner.flush(timeout)
  }
}
