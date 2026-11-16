/*
 * Ported from Meet (https://github.com/suitenumerique/meet, MIT licence,
 * Copyright (c) 2024-2025 DINUM/Etalab):
 * src/frontend/src/features/rooms/livekit/components/blur/UnifiedBackgroundTrackProcessor.ts
 * Changes: blur only.
 */
import {
  BackgroundProcessor,
  type ProcessorWrapper
} from '@livekit/track-processors'
import type { ProcessorOptions, Track } from 'livekit-client'

import {
  type BackgroundProcessorInterface,
  MEDIAPIPE_PATH_WASM,
  type ProcessorConfig,
  SELFIE_SEGMENTER_MODEL_PATH
} from './backgroundConfig'

/** The blur of @livekit/track-processors (Chromium, Safari), seen as a BackgroundProcessorInterface. */
export class UnifiedBackgroundTrackProcessor implements BackgroundProcessorInterface {
  processor: ProcessorWrapper<{ imagePath?: string; blurRadius?: number }>
  opts: ProcessorConfig

  constructor(opts: ProcessorConfig) {
    this.opts = opts
    this.processor = BackgroundProcessor({
      mode: 'background-blur',
      blurRadius: opts.blurRadius,
      assetPaths: {
        tasksVisionFileSet: MEDIAPIPE_PATH_WASM,
        modelAssetPath: SELFIE_SEGMENTER_MODEL_PATH
      }
    })
  }

  init(opts: ProcessorOptions<Track.Kind>): Promise<void> {
    return this.processor.init(opts)
  }

  restart(opts: ProcessorOptions<Track.Kind>): Promise<void> {
    return this.processor.restart(opts)
  }

  destroy(): Promise<void> {
    return this.processor.destroy()
  }

  update(opts: ProcessorConfig): Promise<void> {
    this.opts = opts
    return this.processor.updateTransformerOptions(opts)
  }

  get name(): string {
    return this.processor.name
  }

  get processedTrack(): MediaStreamTrack | undefined {
    return this.processor.processedTrack
  }

  get options(): ProcessorConfig {
    return this.opts
  }
}
