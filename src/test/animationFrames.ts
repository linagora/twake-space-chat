import { act } from '@testing-library/react'

type Callback = (time: number) => void

export interface Frames {
  pending: () => number
  run: (count?: number) => void
  restore: () => void
}

/** A manual clock for requestAnimationFrame: nothing moves until `run`. */
export function controlFrames(): Frames {
  const queue = new Map<number, Callback>()
  let next = 0
  let time = 0
  const request = jest
    .spyOn(window, 'requestAnimationFrame')
    .mockImplementation(callback => {
      next += 1
      queue.set(next, callback)
      return next
    })
  const cancel = jest
    .spyOn(window, 'cancelAnimationFrame')
    .mockImplementation(id => {
      queue.delete(id)
    })
  return {
    pending: () => queue.size,
    run: (count = 1) => {
      act(() => {
        for (let frame = 0; frame < count; frame += 1) {
          const due = [...queue.values()]
          queue.clear()
          time += 16
          for (const callback of due) callback(time)
        }
      })
    },
    restore: () => {
      request.mockRestore()
      cancel.mockRestore()
    }
  }
}

/** Every number written in the inline styles of an element and its children. */
export function stylesOf(root: Element): number[] {
  const styles = [root, ...root.querySelectorAll('*')]
    .map(element => element.getAttribute('style') ?? '')
    .join(' ')
  return (styles.match(/-?\d*\.?\d+/g) ?? []).map(Number)
}

export function reducedMotion(isReduced: boolean): () => void {
  const previous = window.matchMedia
  window.matchMedia = jest.fn().mockImplementation((query: string) => ({
    matches: isReduced && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  }))
  return () => {
    window.matchMedia = previous
  }
}
