/*
 * Ported from Meet (https://github.com/suitenumerique/meet, MIT licence,
 * Copyright (c) 2024-2025 DINUM/Etalab):
 * src/frontend/src/features/rooms/livekit/components/blur/BackgroundCustomProcessor.ts
 * Changes: blur only (no virtual background), no analytics event, the state of
 * a run kept in one object (no non-null assertions), the canvases never looked
 * up in the page (Meet's are never attached to it), imports.
 */
import {
  FilesetResolver,
  ImageSegmenter,
  type ImageSegmenterResult
} from '@mediapipe/tasks-vision'
import type { ProcessorOptions, Track } from 'livekit-client'

import {
  CLEAR_TIMEOUT,
  SET_TIMEOUT,
  TIMEOUT_TICK,
  timerWorkerScript
} from './TimerWorker'
import {
  type BackgroundProcessorInterface,
  MEDIAPIPE_PATH_WASM,
  type ProcessorConfig,
  SELFIE_SEGMENTER_MODEL_PATH
} from './backgroundConfig'

const PROCESSING_WIDTH = 256
const PROCESSING_HEIGHT = 144
/** The sharp edge of the person is softened a little before it is drawn. */
const MASK_EDGE_BLUR_PX = 8
const FRAME_MS = 1000 / 30

/** What one run of the processor holds, from `init` to `destroy`. */
interface Run {
  video: HTMLVideoElement
  output: CanvasRenderingContext2D
  /** Resizes the video to the processing size, then carries the mask. */
  maskCanvas: HTMLCanvasElement
  maskContext: CanvasRenderingContext2D
  /** The mask as an image: its alpha channel is the inference result. */
  mask: ImageData
  segmenter: ImageSegmenter
  timer: Worker
}

function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No 2D canvas context for the blur')
  return context
}

function newCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

/**
 * Blur of the background on the CPU, for the browsers that @livekit/track-processors
 * does not serve (Firefox: no MediaStreamTrackProcessor). MediaPipe segments the
 * person in a small copy of each frame, a canvas draws the person sharp over a
 * blurred copy, and its stream is the processed track. A worker ticks at 30 fps
 * (a timer of the page is throttled in a tab behind).
 * Used by: LiveKitCallMedia, through backgroundProcessors.
 */
export class BackgroundCustomProcessor implements BackgroundProcessorInterface {
  options: ProcessorConfig
  name = 'blur'
  processedTrack?: MediaStreamTrack
  #run?: Run
  /** The first frame came: a camera turned on again does not send the event twice. */
  #isVideoLoaded = false

  constructor(opts: ProcessorConfig) {
    this.options = opts
  }

  async init(opts: ProcessorOptions<Track.Kind>): Promise<void> {
    if (!opts.element) throw new Error('Element is required for processing')
    const video = opts.element as HTMLVideoElement
    const source = opts.track
    const { width = PROCESSING_WIDTH, height = PROCESSING_HEIGHT } =
      source.getSettings()
    const outputCanvas = newCanvas(width, height)
    const maskCanvas = newCanvas(PROCESSING_WIDTH, PROCESSING_HEIGHT)
    const [track] = outputCanvas.captureStream().getVideoTracks()
    if (!track) throw new Error('No tracks found for processing')
    this.processedTrack = track

    const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_PATH_WASM)
    const segmenter = await ImageSegmenter.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: SELFIE_SEGMENTER_MODEL_PATH,
        delegate: 'CPU' // The GPU delegate is not for Firefox
      },
      runningMode: 'VIDEO',
      outputCategoryMask: true,
      outputConfidenceMasks: false
    })
    const timer = new Worker(timerWorkerScript, { name: 'Blurring' })
    const run: Run = {
      video,
      output: context2d(outputCanvas),
      maskCanvas,
      maskContext: context2d(maskCanvas),
      mask: new ImageData(PROCESSING_WIDTH, PROCESSING_HEIGHT),
      segmenter,
      timer
    }
    this.#run = run
    timer.onmessage = ({ data }: MessageEvent<{ id: number }>) => {
      if (data.id === TIMEOUT_TICK) void this.#process(run)
    }
    const tick = (): void => {
      timer.postMessage({ id: SET_TIMEOUT, timeMs: FRAME_MS })
    }
    // When hiding the camera then showing it again, onloadeddata does not fire again
    if (this.#isVideoLoaded) {
      tick()
    } else {
      video.onloadeddata = () => {
        this.#isVideoLoaded = true
        tick()
      }
    }
  }

  update(opts: ProcessorConfig): Promise<void> {
    this.options = opts
    return Promise.resolve()
  }

  /** One frame: segments a small copy, draws it, asks for the next tick. */
  async #process(run: Run): Promise<void> {
    run.maskContext.drawImage(
      run.video,
      0,
      0,
      run.video.videoWidth,
      run.video.videoHeight,
      0,
      0,
      PROCESSING_WIDTH,
      PROCESSING_HEIGHT
    )
    const small = run.maskContext.getImageData(
      0,
      0,
      PROCESSING_WIDTH,
      PROCESSING_HEIGHT
    )
    const result = await new Promise<ImageSegmenterResult>(resolve => {
      run.segmenter.segmentForVideo(small, performance.now(), resolve)
    })
    // Destroyed while segmenting: nothing to draw, no next tick
    if (this.#run !== run) return
    this.#blur(run, result)
    run.timer.postMessage({ id: SET_TIMEOUT, timeMs: FRAME_MS })
  }

  #blur(run: Run, result: ImageSegmenterResult): void {
    const category = result.categoryMask?.getAsUint8Array()
    if (!category) return
    category.forEach((value, i) => {
      run.mask.data[i * 4 + 3] = 255 - value
    })
    run.maskContext.putImageData(run.mask, 0, 0)

    const { output, video } = run
    output.globalCompositeOperation = 'copy'
    output.filter = `blur(${String(MASK_EDGE_BLUR_PX)}px)`
    // The opacity mask
    output.drawImage(
      run.maskCanvas,
      0,
      0,
      PROCESSING_WIDTH,
      PROCESSING_HEIGHT,
      0,
      0,
      video.videoWidth,
      video.videoHeight
    )
    // The person, sharp
    output.globalCompositeOperation = 'source-in'
    output.filter = 'none'
    output.drawImage(video, 0, 0)
    // The background, blurred, behind
    output.globalCompositeOperation = 'destination-over'
    output.filter = `blur(${String(this.options.blurRadius)}px)`
    output.drawImage(video, 0, 0)
  }

  async restart(opts: ProcessorOptions<Track.Kind>): Promise<void> {
    await this.destroy()
    await this.init(opts)
  }

  destroy(): Promise<void> {
    const run = this.#run
    run?.timer.postMessage({ id: CLEAR_TIMEOUT })
    run?.timer.terminate()
    run?.segmenter.close()
    this.#run = undefined
    return Promise.resolve()
  }
}
