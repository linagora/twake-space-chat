import type { Track, TrackProcessor } from 'livekit-client'

declare const __MEDIAPIPE_VERSION__: string

export const SELFIE_SEGMENTER_MODEL_PATH =
  '/assets/mediapipe/models/selfie_segmenter_landscape.tflite'

export const MEDIAPIPE_PATH_WASM = `/assets/mediapipe/wasm/${__MEDIAPIPE_VERSION__}`

export interface ProcessorConfig {
  type: 'blur'
  blurRadius: number
}

export interface BackgroundProcessorInterface extends TrackProcessor<Track.Kind> {
  update(opts: ProcessorConfig): Promise<void>
  options: ProcessorConfig
}
