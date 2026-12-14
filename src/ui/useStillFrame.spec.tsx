/**
 * @jest-environment jsdom
 */
import { act, renderHook } from '@testing-library/react'
import { useStillFrame } from './useStillFrame'

/*
 * Need (memory leak): the still frame of an animated image is an object URL
 * the hook creates. It must be revoked once it is no longer used (another
 * image, no longer still, unmounted), never while shown, and a URL the hook
 * did not create (the fallback `src`) is never revoked.
 */

interface Loader {
  onload?: () => void
  onerror?: () => void
  src: string
}
let loaders: Loader[]
let blobCallbacks: ((blob: Blob | null) => void)[]
let created: string[]
let revoked: string[]
let drawn: unknown[][]
let contexts: string[]

beforeEach(() => {
  loaders = []
  blobCallbacks = []
  created = []
  revoked = []
  drawn = []
  contexts = []
  class FakeImage {
    onload?: () => void
    onerror?: () => void
    crossOrigin: string | null = null
    isCors = false
    private current = ''
    get src(): string {
      return this.current
    }
    // The CORS mode in force when `src` is set is the one the request uses.
    set src(value: string) {
      this.current = value
      this.isCors = this.crossOrigin !== null
    }
    naturalWidth = 4
    naturalHeight = 4
    constructor() {
      loaders.push(this)
    }
  }
  Object.defineProperty(global, 'Image', {
    value: FakeImage,
    configurable: true
  })
  const tainted = new WeakSet<object>()
  HTMLCanvasElement.prototype.getContext = function (
    this: HTMLCanvasElement,
    type: string
  ) {
    contexts.push(type)
    return {
      drawImage: (...args: unknown[]) => {
        const image = args[0] as FakeImage
        const origin = new URL(image.src, window.location.href).origin
        // Browser rule: a cross-origin image loaded without CORS taints.
        if (origin !== window.location.origin && !image.isCors) {
          tainted.add(this)
        }
        drawn.push(args)
      }
    }
  } as never
  HTMLCanvasElement.prototype.toBlob = function (
    this: HTMLCanvasElement,
    cb: BlobCallback
  ) {
    if (tainted.has(this)) {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    }
    blobCallbacks.push(cb)
  }
  let n = 0
  URL.createObjectURL = () => {
    n += 1
    const url = 'blob:still-' + String(n)
    created.push(url)
    return url
  }
  URL.revokeObjectURL = (url: string) => {
    revoked.push(url)
  }
})

/** Loads the pending image and gives its canvas a blob (or null). */
function draw(blob: Blob | null = new Blob(['x'])): void {
  load()
  act(() => blobCallbacks.at(-1)?.(blob))
}

function load(): void {
  act(() => {
    // A handler that throws does not reach the page: the browser reports it.
    try {
      loaders.at(-1)?.onload?.()
    } catch {
      // reported, not rethrown
    }
  })
}

describe('useStillFrame blob URLs', () => {
  it('keeps the still URL while it is shown', () => {
    const { result } = renderHook(() => useStillFrame('a.gif', true))
    draw()
    expect(result.current).toBe('blob:still-1')
    expect(revoked).toEqual([])
  })

  it('revokes the still URL when src changes to another image', () => {
    const { result, rerender } = renderHook(
      ({ src }) => useStillFrame(src, true),
      { initialProps: { src: 'a.gif' } }
    )
    draw()
    rerender({ src: 'b.gif' })
    expect(revoked).toEqual(['blob:still-1'])
    draw()
    expect(result.current).toBe('blob:still-2')
    expect(revoked).toEqual(['blob:still-1'])
  })

  it('revokes the still URL when the image is no longer still', () => {
    const { result, rerender } = renderHook(
      ({ isStill }) => useStillFrame('a.gif', isStill),
      { initialProps: { isStill: true } }
    )
    draw()
    rerender({ isStill: false })
    expect(result.current).toBe('a.gif')
    expect(revoked).toEqual(['blob:still-1'])
  })

  it('revokes the still URL on unmount', () => {
    const { unmount } = renderHook(() => useStillFrame('a.gif', true))
    draw()
    unmount()
    expect(revoked).toEqual(['blob:still-1'])
  })

  it('never revokes src when the canvas gives no blob', () => {
    const { result, unmount } = renderHook(() => useStillFrame('a.gif', true))
    draw(null)
    expect(result.current).toBe('a.gif')
    unmount()
    expect(revoked).toEqual([])
  })

  it('never revokes src when the image fails to load', () => {
    const { result, unmount } = renderHook(() => useStillFrame('a.gif', true))
    act(() => {
      loaders[0]?.onerror?.()
    })
    expect(result.current).toBe('a.gif')
    unmount()
    expect(revoked).toEqual([])
  })

  it('draws the image at the origin of a 2d canvas', () => {
    renderHook(() => useStillFrame('a.gif', true))
    draw()
    expect(contexts).toEqual(['2d'])
    expect(drawn).toEqual([[loaders[0], 0, 0]])
  })

  it('has no frame, creates and revokes nothing without a src', () => {
    const { result, unmount } = renderHook(() => useStillFrame(null, true))
    expect(result.current).toBeNull()
    expect(loaders).toEqual([])
    unmount()
    expect(created).toEqual([])
    expect(revoked).toEqual([])
  })

  it('creates no URL for a blob delivered after unmount', () => {
    const { unmount } = renderHook(() => useStillFrame('a.gif', true))
    load()
    unmount()
    act(() => blobCallbacks[0]?.(new Blob(['x'])))
    expect(created).toEqual([])
    expect(revoked).toEqual([])
  })

  it('creates no URL for a blob of the previous src', () => {
    const { result, rerender } = renderHook(
      ({ src }) => useStillFrame(src, true),
      { initialProps: { src: 'a.gif' } }
    )
    load()
    rerender({ src: 'b.gif' })
    act(() => blobCallbacks[0]?.(new Blob(['x'])))
    expect(created).toEqual([])
    expect(result.current).toBeNull()
    expect(revoked).toEqual([])
  })

  it('still gives a frame when the canvas has no 2d context', () => {
    HTMLCanvasElement.prototype.getContext = (() => null) as never
    const { result } = renderHook(() => useStillFrame('a.gif', true))
    draw()
    expect(result.current).toBe('blob:still-1')
  })

  it('gives the still of an image of another origin (Firefox taints without CORS)', () => {
    const src =
      'https://matrix.example.org/_matrix/client/v1/media/download/s/gif'
    const { result } = renderHook(() => useStillFrame(src, true))
    draw()
    expect(result.current).toBe('blob:still-1')
  })
})
