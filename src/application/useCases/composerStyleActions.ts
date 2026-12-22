import { type InputMethod } from '@/application/analytics/events'
import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type Analytics } from '@/application/ports/Analytics'
import { type RoomRequestError } from '@/application/ports/ChatRepository'
import { type ComposerStyle } from '@/domain/composerStyle'
import { type Result } from '@/domain/result'
import { widthBucketOf } from '@/domain/screenWidth'

import { tracked } from './tracked'

export type FetchComposerStyle = () => Promise<ComposerStyle>

export function makeFetchComposerStyle(deps: {
  accountPrefs: Pick<AccountPrefs, 'fetchComposerStyle'>
}): FetchComposerStyle {
  return () => deps.accountPrefs.fetchComposerStyle()
}

export interface ComposerStylePlace {
  source: 'dialog' | 'settings'
  viewportWidth: number
  screenWidth: number
  preselected?: ComposerStyle
  kept?: boolean
}

export type SaveComposerStyle = (
  style: ComposerStyle,
  input: InputMethod,
  place: ComposerStylePlace
) => Promise<Result<RoomRequestError>>

export function makeSaveComposerStyle(deps: {
  accountPrefs: Pick<AccountPrefs, 'saveComposerStyle'>
  analytics: Analytics
}): SaveComposerStyle {
  const { accountPrefs, analytics } = deps
  return (style, input, place) =>
    tracked(
      analytics,
      {
        name: 'composer_style_changed',
        style,
        input,
        source: place.source,
        viewport: widthBucketOf(place.viewportWidth),
        screen: widthBucketOf(place.screenWidth),
        ...(place.preselected !== undefined && {
          preselected: place.preselected,
          kept: place.kept
        })
      },
      () => accountPrefs.saveComposerStyle(style),
      errorCode => ({ name: 'composer_style_failed', errorCode })
    )
}
