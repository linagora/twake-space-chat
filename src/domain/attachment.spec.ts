import {
  blobSafeMimeType,
  svgCanvasSize,
  computeAttachmentKind,
  computeWaveform,
  thumbnailSize,
  inferMimeType,
  isPlayableAudio,
  isPreviewable,
  isViewablePdf,
  MAX_PREVIEW_BYTES,
  MAX_VIDEO_PREVIEW_BYTES,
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
    expect(isPlayableAudio(makeAttachment('audio', 'a.mp3'))).toBe(true)
    expect(isPlayableAudio(makeAttachment('file', 'a.pdf'))).toBe(false)
    expect(
      isPlayableAudio({
        ...makeAttachment('audio', 'a.mp3'),
        size: MAX_PREVIEW_BYTES + 1
      })
    ).toBe(false)
    expect(isPreviewable(makeAttachment('file', 'a.pdf'))).toBe(false)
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

describe('blobSafeMimeType', () => {
  test.each([
    ['image/png', 'image/png'],
    ['IMAGE/PNG; charset=x', 'image/png'],
    ['video/mp4', 'video/mp4'],
    ['image/svg+xml', 'application/octet-stream'],
    ['text/html', 'application/octet-stream'],
    ['application/xhtml+xml', 'application/octet-stream'],
    ['x/y', 'application/octet-stream'],
    ['', 'application/octet-stream']
  ])('%s becomes %s', (input, expected) => {
    expect(blobSafeMimeType(input)).toBe(expected)
  })

  test('an SVG is an image, whose blob stays an opaque download', () => {
    expect(computeAttachmentKind('image/svg+xml')).toBe('image')
    expect(
      isPreviewable({
        ...makeAttachment('image', 'a.svg'),
        mimeType: 'image/svg+xml'
      })
    ).toBe(true)
  })
})

describe('inferMimeType', () => {
  it('gives a video its type from the extension when the sender gave none', () => {
    expect(inferMimeType('Screen 12.19.14.MOV', '')).toBe('video/quicktime')
    expect(inferMimeType('a.mov', 'application/octet-stream')).toBe(
      'video/quicktime'
    )
    expect(computeAttachmentKind(inferMimeType('a.mov', ''))).toBe('video')
  })

  it('keeps a type that was given, and leaves other files alone', () => {
    expect(inferMimeType('a.mov', 'video/mp4')).toBe('video/mp4')
    expect(inferMimeType('notes.txt', '')).toBe('application/octet-stream')
  })
})

describe('inferMimeType, placeholder of the Flutter client', () => {
  it('reads « file/video » as a video by its extension', () => {
    expect(inferMimeType('Capture du 03-11.WEBM', 'file/video')).toBe(
      'video/webm'
    )
    expect(inferMimeType('photo.webp', 'file/video')).toBe(
      'application/octet-stream'
    )
    expect(inferMimeType('clip.xyz', 'file/video')).toBe(
      'application/octet-stream'
    )
  })

  it('reads « file/image » as an image by its extension', () => {
    expect(inferMimeType('photo.webp', 'file/image')).toBe('image/webp')
    expect(inferMimeType('dance.gif', 'file/image')).toBe('image/gif')
    expect(inferMimeType('clip.webm', 'file/image')).toBe(
      'application/octet-stream'
    )
  })

  it('never makes an SVG of a placeholder: a script can hide in one', () => {
    expect(inferMimeType('script.svg', 'file/image')).toBe(
      'application/octet-stream'
    )
  })

  it('leaves an image without a type a file, as before', () => {
    expect(inferMimeType('photo.webp', 'application/octet-stream')).toBe(
      'application/octet-stream'
    )
    expect(inferMimeType('photo.webp', '')).toBe('application/octet-stream')
  })
})

describe('isPreviewable, size of a video', () => {
  it('shows a video of 36 MB inline, and none above its own limit', () => {
    const video = makeAttachment('video', 'a.mov')

    expect(isPreviewable({ ...video, size: 36 * 1024 * 1024 })).toBe(true)
    expect(isPreviewable({ ...video, size: MAX_VIDEO_PREVIEW_BYTES + 1 })).toBe(
      false
    )
  })
})

describe('isViewablePdf', () => {
  const pdf = {
    ...makeAttachment('file', 'Report.PDF'),
    mimeType: 'application/octet-stream'
  }

  it('opens a PDF, by its type or its name, where the browser shows one', () => {
    expect(isViewablePdf(pdf, true)).toBe(true)
    expect(
      isViewablePdf(
        { ...pdf, name: 'report', mimeType: 'application/pdf; x=1' },
        true
      )
    ).toBe(true)
  })

  it('downloads it where the browser cannot (phones), and any other file', () => {
    expect(isViewablePdf(pdf, false)).toBe(false)
    expect(isViewablePdf(makeAttachment('file', 'notes.txt'), true)).toBe(false)
  })
})

describe('svgCanvasSize', () => {
  test('a huge SVG is scaled down, a small one up, a sizeless one defaults', () => {
    expect(svgCanvasSize(100000, 50000)).toEqual({ width: 4096, height: 2048 })
    expect(svgCanvasSize(10, 10)).toEqual({ width: 512, height: 512 })
    expect(svgCanvasSize(0, 0)).toEqual({ width: 512, height: 512 })
  })
})

describe('thumbnailSize', () => {
  const photo = { mimeType: 'image/jpeg', size: 500_000 }

  it('fits a large image in 800x600, ratio kept', () => {
    expect(thumbnailSize(photo, { width: 1600, height: 1200 })).toEqual({
      width: 800,
      height: 600
    })
    expect(thumbnailSize(photo, { width: 400, height: 1200 })).toEqual({
      width: 200,
      height: 600
    })
  })

  it('skips a GIF and a small image, not a small video', () => {
    expect(
      thumbnailSize(
        { mimeType: 'image/gif', size: 9e6 },
        { width: 2000, height: 2000 }
      )
    ).toBeNull()
    expect(
      thumbnailSize(
        { mimeType: 'image/png', size: 5000 },
        { width: 100, height: 100 }
      )
    ).toBeNull()
    expect(
      thumbnailSize(
        { mimeType: 'video/mp4', size: 5000 },
        { width: 100, height: 100 }
      )
    ).toEqual({ width: 100, height: 100 })
  })
})
