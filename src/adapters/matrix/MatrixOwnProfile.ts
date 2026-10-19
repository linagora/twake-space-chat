import { type MatrixClient } from 'matrix-js-sdk'

import {
  type OwnProfile,
  type OwnProfileData,
  type SaveOwnProfileError
} from '@/application/ports/OwnProfile'
import { type AttachmentUpload } from '@/domain/attachment'
import { type Result } from '@/domain/result'

/** `PUT /profile/{userId}/displayname` and `avatar_url`, when the server allows. */
export class MatrixOwnProfile implements OwnProfile {
  readonly #client: MatrixClient

  constructor(client: MatrixClient) {
    this.#client = client
  }

  async fetchEditable(): Promise<{ name: boolean; avatar: boolean }> {
    try {
      const capabilities = await this.#client.getCapabilities()
      // Allowed unless the server says no (the spec's default)
      return {
        name: capabilities['m.set_displayname']?.enabled !== false,
        avatar: capabilities['m.set_avatar_url']?.enabled !== false
      }
    } catch {
      return { name: false, avatar: false }
    }
  }

  async fetchProfile(): Promise<OwnProfileData> {
    try {
      const info = await this.#client.getProfileInfo(
        this.#client.getSafeUserId()
      )
      return {
        name: info.displayname ?? null,
        avatarUrl: info.avatar_url ?? null
      }
    } catch {
      return { name: null, avatarUrl: null }
    }
  }

  async saveProfile(changes: {
    name?: string
    picture?: AttachmentUpload | null
  }): Promise<Result<SaveOwnProfileError>> {
    try {
      if (changes.name !== undefined) {
        await this.#client.setDisplayName(changes.name)
      }
      if (changes.picture === null) {
        await this.#client.setAvatarUrl('')
      } else if (changes.picture) {
        const { content_uri: url } = await this.#client.uploadContent(
          new Blob([new Uint8Array(changes.picture.data)], {
            type: changes.picture.mimeType
          }),
          { type: changes.picture.mimeType, name: changes.picture.name }
        )
        await this.#client.setAvatarUrl(url)
      }
      return { ok: true }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }
}
