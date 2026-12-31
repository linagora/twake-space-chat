export interface MiniVideo {
  src: string
  label: string
  ratio: number
  time: number
  playing: boolean
  closeLabel: string
}

function createMiniVideo(): {
  get: () => MiniVideo | null
  set: (next: MiniVideo | null) => void
  subscribe: (listener: () => void) => () => void
} {
  let current: MiniVideo | null = null
  const listeners = new Set<() => void>()
  return {
    get: () => current,
    set: next => {
      current = next
      listeners.forEach(listener => {
        listener()
      })
    },
    subscribe: listener => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }
  }
}

export const {
  get: getMiniVideo,
  set: setMiniVideo,
  subscribe: subscribeMiniVideo
} = createMiniVideo()

export const isMiniVideoSrc = (src: string): boolean =>
  getMiniVideo()?.src === src
