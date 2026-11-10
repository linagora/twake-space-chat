import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type RoomManagement,
  type RoomManagementError
} from '@/application/ports/RoomManagement'
import { type AttachmentUpload } from '@/domain/attachment'
import { type Result } from '@/domain/result'
import {
  isValidColor,
  type FollowRequest,
  type PageStyle,
  type PublicPage
} from '@/domain/roomManagement'

import { tracked } from './tracked'

// The Broadcasts (DECISION.md D90): pages people follow, apart from the
// discussions

interface Deps {
  roomManagement: RoomManagement
  analytics: Analytics
}

/** The Broadcasts of the directory anyone may follow or ask to follow. */
export type FetchPublicPages = (term: string) => Promise<readonly PublicPage[]>

export function makeFetchPublicPages({
  roomManagement
}: Pick<Deps, 'roomManagement'>): FetchPublicPages {
  return term => roomManagement.fetchPublicPages(term.trim())
}

export type FollowPage = (
  page: Pick<PublicPage, 'roomId' | 'access'>,
  input: InputMethod
) => Promise<Result<RoomManagementError>>

/** Follows an open Broadcast (join), or asks to follow one on approval (knock). */
export function makeFollowPage({
  roomManagement,
  analytics
}: Deps): FollowPage {
  return (page, input) =>
    tracked(
      analytics,
      { name: 'page_followed', access: page.access, input },
      () =>
        page.access === 'approval'
          ? roomManagement.saveKnock(page.roomId)
          : roomManagement.saveJoin(page.roomId),
      errorCode => ({ name: 'page_follow_failed', errorCode })
    )
}

export type FetchFollowRequests = (
  roomId: string
) => Promise<readonly FollowRequest[]>

export function makeFetchFollowRequests({
  roomManagement
}: Pick<Deps, 'roomManagement'>): FetchFollowRequests {
  return roomId => roomManagement.fetchFollowRequests(roomId)
}

export type AnswerFollowRequest = (
  roomId: string,
  userId: string,
  accept: boolean,
  input: InputMethod
) => Promise<Result<RoomManagementError>>

/** Approved: an invitation lets them in; refused: their request is kicked. */
export function makeAnswerFollowRequest({
  roomManagement,
  analytics
}: Deps): AnswerFollowRequest {
  return (roomId, userId, accept, input) =>
    tracked(
      analytics,
      { name: 'follow_request_answered', roomId, accept, input },
      () =>
        accept
          ? roomManagement.saveMemberInvite(roomId, userId)
          : roomManagement.saveMemberRemoval(roomId, userId),
      errorCode => ({ name: 'follow_request_answer_failed', roomId, errorCode })
    )
}

export type FetchPageStyle = (roomId: string) => Promise<PageStyle>

export function makeFetchPageStyle({
  roomManagement
}: Pick<Deps, 'roomManagement'>): FetchPageStyle {
  return roomId => roomManagement.fetchPageStyle(roomId)
}

export type SavePageStyleError =
  'not_an_image' | 'invalid_color' | RoomManagementError

export type SavePageStyle = (
  roomId: string,
  change: { cover: AttachmentUpload } | { accentColor: string },
  input: InputMethod
) => Promise<Result<SavePageStyleError>>

export function makeSavePageStyle({
  roomManagement,
  analytics
}: Deps): SavePageStyle {
  return (roomId, change, input) =>
    tracked(
      analytics,
      {
        name: 'page_style_saved',
        roomId,
        input,
        ...('cover' in change
          ? { field: 'cover' as const }
          : {
              field: 'accent_color' as const,
              // Sent before the save: a colour refused is not sent
              ...(isValidColor(change.accentColor) && {
                color: change.accentColor
              })
            })
      },
      async (): Promise<Result<SavePageStyleError>> => {
        if ('cover' in change) {
          return change.cover.mimeType.startsWith('image/')
            ? roomManagement.savePageStyle(roomId, change)
            : { ok: false, error: 'not_an_image' }
        }
        return isValidColor(change.accentColor)
          ? roomManagement.savePageStyle(roomId, change)
          : { ok: false, error: 'invalid_color' }
      },
      errorCode => ({ name: 'page_style_save_failed', roomId, errorCode })
    )
}
