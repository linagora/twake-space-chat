import { supportsBackgroundProcessors } from '@livekit/track-processors'

import { UnifiedBackgroundTrackProcessor } from './UnifiedBackgroundTrackProcessor'
import {
  type BackgroundProcessorInterface,
  type ProcessorConfig
} from './backgroundConfig'

const isFirefox = (): boolean =>
  navigator.userAgent.toLowerCase().includes('firefox')

export const isBackgroundSupported = (): boolean =>
  supportsBackgroundProcessors() || isFirefox()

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
