/*
 * Ported from Meet (https://github.com/suitenumerique/meet, MIT licence,
 * Copyright (c) 2024-2025 DINUM/Etalab):
 * src/frontend/src/features/rooms/livekit/components/blur/index.ts
 * Changes: blur only; the processor for Firefox is loaded only there.
 */
import { supportsBackgroundProcessors } from '@livekit/track-processors'

import { UnifiedBackgroundTrackProcessor } from './UnifiedBackgroundTrackProcessor'
import {
  type BackgroundProcessorInterface,
  type ProcessorConfig
} from './backgroundConfig'

/** Firefox has no MediaStreamTrackProcessor: Meet blurs there on the CPU. */
const isFirefox = (): boolean =>
  navigator.userAgent.toLowerCase().includes('firefox')

/** Chromium and Safari through @livekit/track-processors, Firefox through Meet's own processor. */
export const isBackgroundSupported = (): boolean =>
  supportsBackgroundProcessors() || isFirefox()

/**
 * A new processor for a camera track, or undefined where the browser cannot
 * process video. The Firefox one (and MediaPipe tasks-vision) loads there only.
 */
export async function newBackgroundProcessor(
  config: ProcessorConfig
): Promise<BackgroundProcessorInterface | undefined> {
  if (supportsBackgroundProcessors()) {
    return new UnifiedBackgroundTrackProcessor(config)
  }
  if (isFirefox()) {
    const { BackgroundCustomProcessor } =
      await import('./BackgroundCustomProcessor')
    return new BackgroundCustomProcessor(config)
  }
  return undefined
}
