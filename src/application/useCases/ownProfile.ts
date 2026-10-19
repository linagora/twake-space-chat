import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type OwnProfile,
  type SaveOwnProfileError
} from '@/application/ports/OwnProfile'
import { type AttachmentUpload } from '@/domain/attachment'
import { type Result } from '@/domain/result'

import { tracked } from './tracked'

export type SaveOwnProfile = (
  changes: { name?: string; picture?: AttachmentUpload | null },
  input: InputMethod
) => Promise<Result<SaveOwnProfileError>>

/** The user changes their name and picture (Dxxx); never tracks them. */
export function makeSaveOwnProfile(deps: {
  ownProfile: OwnProfile
  analytics: Analytics
}): SaveOwnProfile {
  const { ownProfile, analytics } = deps
  return (changes, input) =>
    tracked(
      analytics,
      {
        name: 'own_profile_saved',
        hasName: changes.name !== undefined,
        picture:
          changes.picture === undefined
            ? 'kept'
            : changes.picture === null
              ? 'removed'
              : 'changed',
        input
      },
      async (): Promise<Result<SaveOwnProfileError>> =>
        changes.picture && !changes.picture.mimeType.startsWith('image/')
          ? { ok: false, error: 'not_an_image' }
          : ownProfile.saveProfile(changes),
      errorCode => ({ name: 'own_profile_save_failed', errorCode })
    )
}
