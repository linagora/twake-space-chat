/*
 * Ported from Meet (https://github.com/suitenumerique/meet, MIT licence,
 * Copyright (c) 2024-2025 DINUM/Etalab):
 * src/frontend/src/features/rooms/livekit/components/blur/index.ts
 * Changes: blur only (virtual backgrounds and face landmarks are not used), no barrel file: constants and types here, the factory in backgroundProcessors.ts.
 */
import type { Track, TrackProcessor } from 'livekit-client'

/** The version of @mediapipe/tasks-vision, set by the build (rsbuild.config.ts). */
declare const __MEDIAPIPE_VERSION__: string

/** The model, from our own origin: Chat never loads code or models from another. */
export const SELFIE_SEGMENTER_MODEL_PATH =
  '/assets/mediapipe/models/selfie_segmenter_landscape.tflite'

/** The wasm of MediaPipe, copied by the build under the version it comes from. */
export const MEDIAPIPE_PATH_WASM = `/assets/mediapipe/wasm/${__MEDIAPIPE_VERSION__}`

/** What the processors take: the blur of the background, with its strength. */
export interface ProcessorConfig {
  type: 'blur'
  blurRadius: number
}

export interface BackgroundProcessorInterface extends TrackProcessor<Track.Kind> {
  update(opts: ProcessorConfig): Promise<void>
  options: ProcessorConfig
}
