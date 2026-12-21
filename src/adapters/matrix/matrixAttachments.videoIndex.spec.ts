import {
  EncryptedAttachment,
  Attachment as WasmAttachment
} from '@matrix-org/matrix-sdk-crypto-wasm'
import { createClient } from 'matrix-js-sdk'

import { uploadAttachment } from './matrixAttachments'

const text = (s: string): Uint8Array => Uint8Array.from(s, c => c.charCodeAt(0))
const u32 = (n: number): Uint8Array => {
  const b = new Uint8Array(4)
  new DataView(b.buffer).setUint32(0, n)
  return b
}
const cat = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}
const box = (type: string, ...payload: Uint8Array[]): Uint8Array => {
  const body = cat(...payload)
  return cat(u32(8 + body.length), text(type), body)
}

const FTYP = box('ftyp', text('qt  '), u32(0), text('qt  '))
const MDAT = box('mdat', text('AAAABBBBBBCC'))
const stco = box('stco', u32(0), u32(1), u32(FTYP.length + 8))
const MOOV = box(
  'moov',
  box('trak', box('mdia', box('minf', box('stbl', stco))))
)
const MOOV_LAST = cat(FTYP, MDAT, MOOV)

const upload = async (
  data: Uint8Array,
  mimeType: string,
  isEncrypted = false
): Promise<{
  blob: Blob
  content: Record<string, unknown>
}> => {
  const client = createClient({ baseUrl: 'http://localhost' })
  let blob = new Blob([])
  jest.spyOn(client, 'uploadContent').mockImplementation(file => {
    blob = file as Blob
    return Promise.resolve({ content_uri: 'mxc://hs/up' })
  })
  const content = await uploadAttachment(
    client,
    { name: 'clip', mimeType, data, thumbnail: null },
    isEncrypted
  )
  return { blob, content }
}

const bytesOf = async (blob: Blob): Promise<Uint8Array> =>
  new Uint8Array(await blob.arrayBuffer())

const typeAt = (data: Uint8Array, at: number): string =>
  String.fromCharCode(...data.subarray(at + 4, at + 8))

afterEach(() => {
  jest.restoreAllMocks()
})

describe('uploadAttachment, video index', () => {
  it.each(['video/quicktime', 'video/mp4'])(
    'uploads a %s with its index first in a clear room',
    async mimeType => {
      const { blob, content } = await upload(MOOV_LAST, mimeType)

      const sent = await bytesOf(blob)
      expect(sent.length).toBe(MOOV_LAST.length)
      expect(typeAt(sent, FTYP.length)).toBe('moov')
      expect(typeAt(sent, FTYP.length + MOOV.length)).toBe('mdat')
      expect(content.info).toMatchObject({ size: sent.length })
    }
  )

  it('uploads a non-video attachment with the same bytes unchanged', async () => {
    const { blob } = await upload(MOOV_LAST, 'application/octet-stream')

    expect(Array.from(await bytesOf(blob))).toEqual(Array.from(MOOV_LAST))
  })

  it('uploads a video that is no container unchanged', async () => {
    const junk = cat(text('OggS'), new Uint8Array(30))

    const { blob } = await upload(junk, 'video/mp4')

    expect(Array.from(await bytesOf(blob))).toEqual(Array.from(junk))
  })

  it('still sends a decryptable video in an encrypted room, bytes as given', async () => {
    const { blob, content } = await upload(MOOV_LAST, 'video/quicktime', true)

    const decrypted = WasmAttachment.decrypt(
      new EncryptedAttachment(await bytesOf(blob), JSON.stringify(content.file))
    )
    expect(Array.from(decrypted)).toEqual(Array.from(MOOV_LAST))
  })
})
