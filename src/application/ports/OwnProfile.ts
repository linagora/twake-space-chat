import { type AttachmentUpload } from '@/domain/attachment'
import { type Result } from '@/domain/result'

export type SaveOwnProfileError = 'request_failed' | 'not_an_image'

export interface OwnProfileData {
  name: string | null
  avatarUrl: string | null
}

export interface OwnProfile {
  fetchEditable(): Promise<{ name: boolean; avatar: boolean }>
  fetchProfile(): Promise<OwnProfileData>
  saveProfile(changes: {
    name?: string
    picture?: AttachmentUpload | null
  }): Promise<Result<SaveOwnProfileError>>
}
