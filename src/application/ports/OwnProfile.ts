import { type AttachmentUpload } from '@/domain/attachment'
import { type Result } from '@/domain/result'

export type SaveOwnProfileError = 'request_failed' | 'not_an_image'

/** The name and picture of the user, as the Matrix profile holds them. */
export interface OwnProfileData {
  name: string | null
  /** An mxc URL. */
  avatarUrl: string | null
}

/**
 * What the user writes about themself in the Matrix profile (Dxxx):
 * the name and the picture.
 */
export interface OwnProfile {
  /** What the server lets the user change (`m.set_displayname`, `m.set_avatar_url`). */
  fetchEditable(): Promise<{ name: boolean; avatar: boolean }>
  fetchProfile(): Promise<OwnProfileData>
  /** Each field is left alone when absent; a null picture removes it. */
  saveProfile(changes: {
    name?: string
    picture?: AttachmentUpload | null
  }): Promise<Result<SaveOwnProfileError>>
}
