import { createLocalVideoTrack, type LocalVideoTrack } from 'livekit-client'

import { type CameraPreviewHandle } from '@/application/ports/CallMedia'
import { type CallBackgroundEffect } from '@/domain/call'

import {
  BLUR_RADIUS,
  readBackgroundEffect
} from './background/backgroundChoice'
import { type BackgroundProcessorInterface } from './background/backgroundConfig'
import type * as BackgroundProcessors from './background/backgroundProcessors'

/**
 * The processing of the camera (MediaPipe, @livekit/track-processors) is a
 * chunk of its own, loaded by the first blur and never for a call without it.
 */
export const loadProcessors = (): Promise<typeof BackgroundProcessors> =>
  import('./background/backgroundProcessors')

/**
 * Puts an effect on a camera track, the one of the room or of the screen
 * before a call, as Meet does when the camera turns on (useJoinTracks,
 * EffectsConfiguration.toggleEffect): none stops the processor, a blur changes
 * the one in place or sets a new one. Throws when the browser cannot start it.
 */
export async function applyBackgroundEffect(
  track: LocalVideoTrack,
  effect: CallBackgroundEffect
): Promise<void> {
  const processor = track.getProcessor() as
    BackgroundProcessorInterface | undefined
  if (effect === 'none') {
    if (processor) await track.stopProcessor()
    return
  }
  const config = { type: 'blur', blurRadius: BLUR_RADIUS[effect] } as const
  if (processor) {
    await processor.update(config)
    return
  }
  const created = await (await loadProcessors()).newBackgroundProcessor(config)
  if (created) await track.setProcessor(created)
}

/** The camera of the screen before a call: outside any room, its own track. */
export class CameraPreview implements CameraPreviewHandle {
  isClosed = false

  constructor(readonly track: LocalVideoTrack) {}

  attach(element: HTMLMediaElement): () => void {
    this.track.attach(element)
    return () => {
      this.track.detach(element)
    }
  }

  /** The processor goes with the camera: MediaPipe and its worker would leak. */
  close(): void {
    if (this.isClosed) return
    this.isClosed = true
    if (this.track.getProcessor()) {
      // eslint-disable-next-line no-restricted-syntax -- expected: the camera goes out anyway
      void this.track.stopProcessor().catch(() => undefined)
    }
    this.track.stop()
  }
}

/**
 * Opens the camera and shows the effect kept. null: the browser refused the
 * camera. A blur that cannot start leaves the picture clear.
 */
export async function openCameraPreview(
  deviceId?: string
): Promise<CameraPreview | null> {
  let track: LocalVideoTrack
  try {
    track = await createLocalVideoTrack(
      deviceId ? { deviceId: { exact: deviceId } } : {}
    )
    // eslint-disable-next-line no-restricted-syntax -- expected: the browser refuses the camera
  } catch {
    return null
  }
  const preview = new CameraPreview(track)
  const effect = readBackgroundEffect()
  if (effect !== 'none') {
    try {
      if ((await loadProcessors()).isBackgroundSupported()) {
        await applyBackgroundEffect(track, effect)
      }
      // eslint-disable-next-line no-restricted-syntax -- expected: a model or a browser that cannot process the camera
    } catch {
      // The picture stays as the camera gives it
    }
  }
  return preview
}
