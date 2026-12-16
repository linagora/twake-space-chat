import { type InputMethod } from '@/application/analytics/events'
import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type Analytics } from '@/application/ports/Analytics'
import { type RoomRequestError } from '@/application/ports/ChatRepository'
import { type ComposerStyle } from '@/domain/composerStyle'
import { type Result } from '@/domain/result'
import { widthBucketOf } from '@/domain/screenWidth'

import { tracked } from './tracked'

export type FetchComposerStyle = () => Promise<ComposerStyle>

/** The composer of the account: the new one until the user chose (D681). */
export function makeFetchComposerStyle(deps: {
  accountPrefs: Pick<AccountPrefs, 'fetchComposerStyle'>
}): FetchComposerStyle {
  return () => deps.accountPrefs.fetchComposerStyle()
}

/** Where the choice was made, and the widths then (the use case buckets them). */
export interface ComposerStylePlace {
  source: 'dialog' | 'settings'
  viewportWidth: number
  screenWidth: number
  /** The dialog only: the style it started on, and whether the user kept it (Dxxx). */
  preselected?: ComposerStyle
  kept?: boolean
}

export type SaveComposerStyle = (
  style: ComposerStyle,
  input: InputMethod,
  place: ComposerStylePlace
) => Promise<Result<RoomRequestError>>

/** Keeps the composer chosen in the account data (D681). */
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
