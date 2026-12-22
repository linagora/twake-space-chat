/** @jest-environment jsdom */
import { readMediaInfo } from './mediaInfo'

const NONE = { dimensions: null, duration: null, thumbnail: null }

let revokeObjectURL: jest.Mock
let createObjectURL: jest.Mock
let drawImage: jest.Mock
let canvasBlob: Blob | null
let video: { width: number; height: number; duration: number }
let onTooBig: (() => void) | null = null
let loadVideo: 'data' | 'error' | 'never'
let close: jest.Mock

function bigFile(name: string, type: string, size = 500 * 1024): File {
  const file = new File(['x'], name, { type })
  Object.defineProperty(file, 'size', { value: size })
  return file
}

function jpeg(): Blob {
  const blob = new Blob(['jpeg'])
  Object.defineProperty(blob, 'arrayBuffer', {
    value: () => Promise.resolve(new Uint8Array([1, 2, 3]).buffer)
  })
  return blob
}

beforeEach(() => {
  revokeObjectURL = jest.fn()
  createObjectURL = jest.fn(() => 'blob:media')
  URL.createObjectURL = createObjectURL
  URL.revokeObjectURL = revokeObjectURL
  drawImage = jest.fn()
  canvasBlob = jpeg()
  close = jest.fn()
  loadVideo = 'data'
  video = { width: 1920, height: 1080, duration: 12.3456 }
  onTooBig = null
  jest
    .spyOn(HTMLMediaElement.prototype, 'duration', 'get')
    .mockImplementation(() => video.duration)
  jest
    .spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get')
    .mockImplementation(() => video.width)
  jest
    .spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get')
    .mockImplementation(() => video.height)
  jest
    .spyOn(HTMLMediaElement.prototype, 'src', 'set')
    .mockImplementation(function (this: HTMLMediaElement) {
      queueMicrotask(() => {
        if (loadVideo === 'data') this.onloadeddata?.(new Event('loadeddata'))
        if (loadVideo === 'error') this.onerror?.(new Event('error'))
      })
    })
  jest
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockImplementation(() => ({ drawImage }) as never)
  jest.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(cb => {
    if (onTooBig) onTooBig()
    cb(canvasBlob)
  })
  Object.defineProperty(globalThis, 'createImageBitmap', {
    configurable: true,
    writable: true,
    value: jest.fn().mockResolvedValue({ width: 4000, height: 3000, close })
  })
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe('readMediaInfo, what a bubble needs to reserve its place', () => {
  it('gives the size of a readable image and a thumbnail within 800x600', async () => {
    const info = await readMediaInfo(bigFile('photo.png', 'image/png'))

    expect(info.dimensions).toEqual({ width: 4000, height: 3000 })
    expect(info.duration).toBeNull()
    expect(info.thumbnail).toEqual({
      data: new Uint8Array([1, 2, 3]),
      width: 800,
      height: 600
    })
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 800, 600)
  })

  it('frees the decoded image once read', async () => {
    await readMediaInfo(bigFile('photo.png', 'image/png'))

    expect(close).toHaveBeenCalledTimes(1)
  })

  it('gives the size but no thumbnail for a small image', async () => {
    ;(createImageBitmap as jest.Mock).mockResolvedValue({
      width: 200,
      height: 100,
      close
    })

    const info = await readMediaInfo(bigFile('icon.png', 'image/png', 2048))

    expect(info.dimensions).toEqual({ width: 200, height: 100 })
    expect(info.thumbnail).toBeNull()
  })

  it('gives the size but no thumbnail for a GIF (thumbnailSize says none)', async () => {
    const info = await readMediaInfo(bigFile('anim.gif', 'image/gif'))

    expect(info.dimensions).toEqual({ width: 4000, height: 3000 })
    expect(info.thumbnail).toBeNull()
  })

  it('gives no thumbnail when the canvas cannot make a JPEG', async () => {
    canvasBlob = null

    const info = await readMediaInfo(bigFile('photo.png', 'image/png'))

    expect(info.dimensions).toEqual({ width: 4000, height: 3000 })
    expect(info.thumbnail).toBeNull()
  })

  it('still gives the thumbnail when the browser offers no 2D canvas', async () => {
    jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(() => null)

    const info = await readMediaInfo(bigFile('photo.png', 'image/png'))

    expect(info.dimensions).toEqual({ width: 4000, height: 3000 })
    expect(info.thumbnail).toEqual({
      data: new Uint8Array([1, 2, 3]),
      width: 800,
      height: 600
    })
  })

  it('gives the size of a video one pixel wide', async () => {
    video.width = 1
    video.height = 1

    const info = await readMediaInfo(bigFile('dot.mp4', 'video/mp4'))

    expect(info.dimensions).toEqual({ width: 1, height: 1 })
  })

  it('gives nothing for an image the browser cannot read', async () => {
    ;(createImageBitmap as jest.Mock).mockRejectedValue(new Error('corrupt'))

    expect(await readMediaInfo(bigFile('bad.png', 'image/png'))).toEqual(NONE)
  })

  it('gives size, length in ms and a first-frame thumbnail of a video at loadeddata', async () => {
    const info = await readMediaInfo(bigFile('clip.mp4', 'video/mp4'))

    expect(info).toEqual({
      dimensions: { width: 1920, height: 1080 },
      duration: 12346,
      thumbnail: { data: new Uint8Array([1, 2, 3]), width: 800, height: 450 }
    })
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:media')
  })

  it('knows a video by its extension when the browser gave no type', async () => {
    const info = await readMediaInfo(bigFile('movie.mov', ''))

    expect(info.dimensions).toEqual({ width: 1920, height: 1080 })
    expect(info.duration).toBe(12346)
  })

  it('has no size and no thumbnail for a video with no picture (audio track only)', async () => {
    video.width = 0
    video.height = 0

    const info = await readMediaInfo(bigFile('clip.mp4', 'video/mp4'))

    expect(info.dimensions).toBeNull()
    expect(info.thumbnail).toBeNull()
    expect(info.duration).toBe(12346)
  })

  it('has no length for a video of unknown duration (a stream)', async () => {
    video.duration = Infinity

    const info = await readMediaInfo(bigFile('live.mp4', 'video/mp4'))

    expect(info.duration).toBeNull()
    expect(info.dimensions).toEqual({ width: 1920, height: 1080 })
  })

  it('still gives size and length when the thumbnail fails', async () => {
    onTooBig = () => {
      throw new Error('no canvas')
    }

    const info = await readMediaInfo(bigFile('clip.mp4', 'video/mp4'))

    expect(info.dimensions).toEqual({ width: 1920, height: 1080 })
    expect(info.duration).toBe(12346)
    expect(info.thumbnail).toBeNull()
  })

  it('gives nothing for a video that fails to load, and frees its local URL', async () => {
    loadVideo = 'error'

    expect(await readMediaInfo(bigFile('bad.mp4', 'video/mp4'))).toEqual(NONE)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:media')
  })

  it('gives nothing, and frees its local URL, for a video that never answers within 10 s', async () => {
    jest.useFakeTimers()
    loadVideo = 'never'
    try {
      const pending = readMediaInfo(bigFile('stuck.mp4', 'video/mp4'))

      await jest.advanceTimersByTimeAsync(9_999)
      expect(revokeObjectURL).not.toHaveBeenCalled()
      await jest.advanceTimersByTimeAsync(1)

      expect(await pending).toEqual(NONE)
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:media')
    } finally {
      jest.useRealTimers()
    }
  })

  it('gives nothing for a file that is neither image nor video', async () => {
    expect(await readMediaInfo(bigFile('note.txt', 'text/plain'))).toEqual(NONE)
    expect(createImageBitmap).not.toHaveBeenCalled()
  })

  describe('an .ogg, audio or video by its content (#1163)', () => {
    it('is a video/ogg when it has a video track', async () => {
      const info = await readMediaInfo(bigFile('clip.ogg', 'audio/ogg'))

      expect(info.mimeType).toBe('video/ogg')
      expect(info.dimensions).toEqual({ width: 1920, height: 1080 })
    })

    it('stays audio when it has no video track', async () => {
      video.width = 0
      video.height = 0

      const info = await readMediaInfo(bigFile('voice.ogg', 'audio/ogg'))

      expect(info).toEqual(NONE)
    })

    it('is not read when it is typed as something else (a PDF named .ogg)', async () => {
      const info = await readMediaInfo(bigFile('fake.ogg', 'application/pdf'))

      expect(info).toEqual(NONE)
      expect(createObjectURL).not.toHaveBeenCalled()
    })

    it('is not read when audio/ogg is the name of a file that is no .ogg', async () => {
      const info = await readMediaInfo(bigFile('song.mp3', 'audio/ogg'))

      expect(info).toEqual(NONE)
      expect(createObjectURL).not.toHaveBeenCalled()
    })
  })
})
