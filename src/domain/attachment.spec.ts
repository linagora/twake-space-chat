import {
  computeAttachmentKind,
  computeWaveform,
  fitPreview,
  formatDuration,
  isPreviewable,
  MAX_PREVIEW_BYTES,
  type Attachment
} from './attachment'

const makeAttachment = (
  kind: Attachment['kind'],
  name: string
): Attachment => ({
  kind,
  name,
  mimeType: 'x/y',
  size: 1,
  isEncrypted: true,
  dimensions: null,
  duration: null
})

describe('isPreviewable', () => {
  it('shows images and videos inline, up to a size, and nothing else', () => {
    const image = makeAttachment('image', 'a.png')

    expect(isPreviewable(image)).toBe(true)
    expect(isPreviewable({ ...image, size: null })).toBe(true)
    expect(isPreviewable({ ...image, size: MAX_PREVIEW_BYTES + 1 })).toBe(false)
    expect(isPreviewable(makeAttachment('video', 'a.mp4'))).toBe(true)
    expect(isPreviewable(makeAttachment('audio', 'a.ogg'))).toBe(false)
    expect(isPreviewable(makeAttachment('file', 'a.pdf'))).toBe(false)
  })
})

describe('formatDuration', () => {
  it('writes minutes and seconds, hours only past one', () => {
    expect(formatDuration(5_000)).toBe('0:05')
    expect(formatDuration(65_400)).toBe('1:05')
    expect(formatDuration(3_725_000)).toBe('1:02:05')
    expect(formatDuration(-1)).toBe('0:00')
  })
})

describe('fitPreview', () => {
  it('shrinks a large image to the box, keeping its proportions', () => {
    expect(fitPreview({ width: 1600, height: 900 }, 320)).toEqual({
      width: 320,
      height: 180
    })
  })

  it('never enlarges a small image', () => {
    expect(fitPreview({ width: 100, height: 50 }, 320)).toEqual({
      width: 100,
      height: 50
    })
  })

  it('keeps a very thin image wide enough to see, cropped', () => {
    expect(fitPreview({ width: 40, height: 2000 }, 320)).toEqual({
      width: 40,
      height: 320
    })
    expect(fitPreview({ width: 200, height: 4000 }, 320)).toEqual({
      width: 80,
      height: 320
    })
  })

  it('uses a square without dimensions', () => {
    expect(fitPreview(null, 320)).toEqual({ width: 320, height: 320 })
  })
})

describe('computeWaveform', () => {
  it('keeps the loudest sample of each slice, the loudest at 1024', () => {
    const samples = Float32Array.from([0.1, -0.5, 0.25, 0, -0.125, 0.0625])

    expect(computeWaveform(samples, 3)).toEqual([1024, 512, 256])
  })

  it('gives fewer points than asked for a short sound, none for silence', () => {
    expect(computeWaveform(Float32Array.from([0.5]), 100)).toEqual([1024])
    expect(computeWaveform(Float32Array.from([0, 0]), 2)).toEqual([0, 0])
    expect(computeWaveform(new Float32Array(0))).toEqual([])
  })
})

describe('computeAttachmentKind', () => {
  it('tells images, videos, audio and files apart', () => {
    expect(computeAttachmentKind('image/png')).toBe('image')
    expect(computeAttachmentKind('video/mp4')).toBe('video')
    expect(computeAttachmentKind('audio/ogg')).toBe('audio')
    expect(computeAttachmentKind('application/pdf')).toBe('file')
  })
})
