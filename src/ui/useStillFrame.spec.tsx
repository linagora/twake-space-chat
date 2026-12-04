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

type Loader = { onload?: () => void; onerror?: () => void; src: string }
let loaders: Loader[]
let blobCallbacks: Array<(blob: Blob | null) => void>
let created: string[]
let revoked: string[]

beforeEach(() => {
  loaders = []
  blobCallbacks = []
  created = []
  revoked = []
  class FakeImage {
    onload?: () => void
    onerror?: () => void
    src = ''
    naturalWidth = 4
    naturalHeight = 4
    constructor() {
      loaders.push(this)
    }
  }
  global.Image = FakeImage as unknown as typeof Image
  HTMLCanvasElement.prototype.getContext = (() => ({
    drawImage: () => undefined
  })) as never
  HTMLCanvasElement.prototype.toBlob = ((cb: (b: Blob | null) => void) => {
    blobCallbacks.push(cb)
  }) as never
  let n = 0
  URL.createObjectURL = () => {
    const url = `blob:still-${++n}`
    created.push(url)
    return url
  }
  URL.revokeObjectURL = (url: string) => {
    revoked.push(url)
  }
})

/** Loads the pending image and gives its canvas a blob (or null). */
function draw(blob: Blob | null = new Blob(['x'])) {
  act(() => loaders[loaders.length - 1].onload?.())
  act(() => blobCallbacks[blobCallbacks.length - 1](blob))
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
    act(() => loaders[0].onerror?.())
    expect(result.current).toBe('a.gif')
    unmount()
    expect(revoked).toEqual([])
  })
})
