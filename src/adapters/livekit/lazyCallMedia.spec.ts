import { type CallChoice } from '@/domain/call'
import { InMemoryCallMedia } from '@/test/fakes/InMemoryCalls'

import { lazyCallMedia } from './lazyCallMedia'

const server = { url: 'wss://livekit.test', token: 'token', isEncrypted: false }
const choice: CallChoice = {
  withCamera: false,
  withMicrophone: true
}

describe('lazyCallMedia', () => {
  it('loads the media on the first connection only', async () => {
    const inner = new InMemoryCallMedia()
    const load = jest.fn(() => Promise.resolve(inner))
    const media = lazyCallMedia(load)

    expect(media.tiles()).toEqual([])
    expect(load).not.toHaveBeenCalled()

    await media.connect(server, choice)
    await media.setMicrophone(false)

    expect(load).toHaveBeenCalledTimes(1)
    expect(inner.connected).toEqual({ server, choice })
    expect(inner.toggles).toEqual(['microphone:false'])
  })

  it('hands over the keys received before the media loaded', async () => {
    const inner = new InMemoryCallMedia()
    const media = lazyCallMedia(() => Promise.resolve(inner))

    media.setMediaKey(new Uint8Array([1]), 0, '@alice:test:DEVICE')
    await media.connect(server, choice)

    expect(inner.keys).toEqual([
      { index: 0, participantId: '@alice:test:DEVICE' }
    ])
  })

  it('tells its listeners about the changes of the loaded media', async () => {
    const inner = new InMemoryCallMedia()
    const media = lazyCallMedia(() => Promise.resolve(inner))
    const listener = jest.fn()
    media.subscribe(listener)

    await media.connect(server, choice)
    inner.notifyChange()

    expect(listener).toHaveBeenCalledTimes(1)
  })

  // Need of 2026-11-21 (the screen before a call shows the camera as the call
  // will send it): the preview is the camera of the media, opened before any call
  it('opens the camera of the screen before a call on the loaded media, and puts that one out', async () => {
    const inner = new InMemoryCallMedia()
    const load = jest.fn(() => Promise.resolve(inner))
    const media = lazyCallMedia(load)

    const preview = await media.openCameraPreview('cam2')

    expect(load).toHaveBeenCalledTimes(1)
    expect(inner.previews.map(opened => opened.deviceId)).toEqual(['cam2'])
    const video = {} as HTMLMediaElement
    const detach = preview?.attach(video)
    expect(inner.previews[0]?.elements.has(video)).toBe(true)
    detach?.()
    expect(inner.previews[0]?.elements.has(video)).toBe(false)
    preview?.close()
    expect(inner.previews[0]?.isClosed).toBe(true)
  })

  it('a camera the browser refuses for the preview is null', async () => {
    const inner = new InMemoryCallMedia()
    inner.previewRefused = true
    const media = lazyCallMedia(() => Promise.resolve(inner))

    expect(await media.openCameraPreview()).toBeNull()
  })

  it('fails the connection when the media cannot load, and tries again next time', async () => {
    const inner = new InMemoryCallMedia()
    const load = jest
      .fn<Promise<InMemoryCallMedia>, []>()
      .mockRejectedValueOnce(new Error('Loading chunk failed'))
      .mockResolvedValueOnce(inner)
    const media = lazyCallMedia(load)

    expect(await media.connect(server, choice)).toEqual({
      ok: false,
      error: 'connection_failed'
    })
    expect(await media.connect(server, choice)).toEqual({ ok: true })
  })
})
