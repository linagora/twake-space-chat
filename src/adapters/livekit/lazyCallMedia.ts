import { type CallMedia } from '@/application/ports/CallMedia'

import { readBackgroundEffect } from './background/backgroundChoice'

/**
 * The media of the calls, loaded by the first action that needs it:
 * livekit-client stays out of the first page (npm run budget). Until then
 * there is no call: no tile, no caption, and the keys wait.
 */
export function lazyCallMedia(
  load: () => Promise<CallMedia> = () =>
    import('./LiveKitCallMedia').then(module => new module.LiveKitCallMedia())
): CallMedia {
  let media: CallMedia | null = null
  let loading: Promise<CallMedia> | null = null
  const listeners = new Set<() => void>()
  const disconnectListeners = new Set<(reason: string) => void>()
  const pendingKeys: [Uint8Array, number, string][] = []

  const loaded = (): Promise<CallMedia> => {
    loading ??= load().then(
      loadedMedia => {
        media = loadedMedia
        for (const key of pendingKeys.splice(0)) loadedMedia.setMediaKey(...key)
        loadedMedia.subscribe(() => {
          listeners.forEach(listener => {
            listener()
          })
        })
        loadedMedia.subscribeDisconnected(reason => {
          disconnectListeners.forEach(listener => {
            listener(reason)
          })
        })
        return loadedMedia
      },
      (error: unknown) => {
        // A chunk that failed to load (a new release, the network) is tried again
        loading = null
        throw error
      }
    )
    return loading
  }

  return {
    preload: () => {
      // eslint-disable-next-line no-restricted-syntax -- expected: connect asks again and reports the failure
      loaded().catch(() => undefined)
    },
    connect: (server, choice) =>
      loaded().then(
        loadedMedia => loadedMedia.connect(server, choice),
        () => ({ ok: false, error: 'connection_failed' }) as const
      ),
    disconnect: () =>
      loading
        ? loading.then(loadedMedia => loadedMedia.disconnect())
        : Promise.resolve(),
    setMediaKey: (key, index, participantId) => {
      if (media) media.setMediaKey(key, index, participantId)
      else pendingKeys.push([key, index, participantId])
    },
    setMicrophone: isOn =>
      loaded().then(loadedMedia => loadedMedia.setMicrophone(isOn)),
    setCamera: isOn =>
      loaded().then(loadedMedia => loadedMedia.setCamera(isOn)),
    setScreenShare: isOn =>
      loaded().then(loadedMedia => loadedMedia.setScreenShare(isOn)),
    fetchDevices: kind =>
      loaded().then(loadedMedia => loadedMedia.fetchDevices(kind)),
    switchDevice: (kind, deviceId) =>
      loaded().then(loadedMedia => loadedMedia.switchDevice(kind, deviceId)),
    supportsBackgroundEffect: () =>
      loaded().then(
        loadedMedia => loadedMedia.supportsBackgroundEffect(),
        () => false
      ),
    // Before the media is loaded the choice is only read from the storage
    backgroundEffect: () => media?.backgroundEffect() ?? readBackgroundEffect(),
    setBackgroundEffect: effect =>
      loaded().then(
        loadedMedia => loadedMedia.setBackgroundEffect(effect),
        () => false
      ),
    openCameraPreview: deviceId =>
      loaded().then(
        loadedMedia => loadedMedia.openCameraPreview(deviceId),
        () => null
      ),
    tiles: () => media?.tiles() ?? [],
    recordingMode: () => media?.recordingMode() ?? null,
    isAudioBlocked: () => media?.isAudioBlocked() ?? false,
    startAudio: () => media?.startAudio() ?? Promise.resolve(),
    captions: () => media?.captions() ?? [],
    attach: (tileId, element) =>
      media ? media.attach(tileId, element) : () => undefined,
    subscribeDisconnected: listener => {
      disconnectListeners.add(listener)
      return () => {
        disconnectListeners.delete(listener)
      }
    },
    subscribe: listener => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }
  }
}
