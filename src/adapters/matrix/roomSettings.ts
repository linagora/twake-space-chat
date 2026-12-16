import { EventType, type MatrixClient } from 'matrix-js-sdk'

import { type RoomManagementError } from '@/application/ports/RoomManagement'
import { type AttachmentUpload } from '@/domain/attachment'
import { PAGE_STYLE_TYPE } from '@/domain/extensions'
import { type Result } from '@/domain/result'
import { type PageStyle } from '@/domain/roomManagement'

import { liveState } from './liveState'
import { attempt } from './roomManagementSupport'
import { membersAddChannelsContent, powerLevelsOf } from './roomPermissions'

function uploadOf(
  client: MatrixClient,
  file: AttachmentUpload
): ReturnType<MatrixClient['uploadContent']> {
  return client.uploadContent(
    new Blob([new Uint8Array(file.data)], { type: file.mimeType }),
    { type: file.mimeType, name: file.name }
  )
}

/** A state event of the room made of one flag or value, with an empty key. */
export function changeRoomState(
  client: MatrixClient,
  roomId: string,
  type: Parameters<MatrixClient['sendStateEvent']>[1],
  content: Record<string, unknown>
): Promise<Result<RoomManagementError>> {
  return attempt(async () => {
    await client.sendStateEvent(roomId, type, content, '')
  })
}

/** The switch of D950: the power levels of the space, or `not_found`. */
export function changeMembersAddChannels(
  client: MatrixClient,
  spaceId: string,
  enabled: boolean
): Promise<Result<RoomManagementError>> {
  const room = client.getRoom(spaceId)
  if (!room) return Promise.resolve({ ok: false, error: 'not_found' })
  return changeRoomState(
    client,
    spaceId,
    EventType.RoomPowerLevels,
    membersAddChannelsContent(powerLevelsOf(room), enabled)
  )
}

export function changeRoomSettings(
  client: MatrixClient,
  roomId: string,
  settings: { name?: string; topic?: string }
): Promise<Result<RoomManagementError>> {
  return attempt(async () => {
    if (settings.name !== undefined) {
      await client.setRoomName(roomId, settings.name)
    }
    if (settings.topic !== undefined) {
      await client.setRoomTopic(roomId, settings.topic)
    }
  })
}

export function changeRoomAvatar(
  client: MatrixClient,
  roomId: string,
  file: AttachmentUpload
): Promise<Result<RoomManagementError>> {
  return attempt(async () => {
    const { content_uri: url } = await uploadOf(client, file)
    await client.sendStateEvent(roomId, EventType.RoomAvatar, { url }, '')
  })
}

export function readPageStyle(client: MatrixClient, roomId: string): PageStyle {
  const content: Record<string, unknown> =
    liveState(client.getRoom(roomId))
      ?.getStateEvents(PAGE_STYLE_TYPE, '')
      ?.getContent() ?? {}
  return {
    coverUrl: typeof content.cover_url === 'string' ? content.cover_url : null,
    accentColor:
      typeof content.accent_color === 'string' ? content.accent_color : null
  }
}

export function changePageStyle(
  client: MatrixClient,
  roomId: string,
  change: { cover?: AttachmentUpload; accentColor?: string }
): Promise<Result<RoomManagementError>> {
  return attempt(async () => {
    const style = readPageStyle(client, roomId)
    const coverUrl = change.cover
      ? (await uploadOf(client, change.cover)).content_uri
      : style.coverUrl
    const accentColor = change.accentColor ?? style.accentColor
    await client.sendStateEvent(
      roomId,
      PAGE_STYLE_TYPE,
      {
        ...(coverUrl ? { cover_url: coverUrl } : {}),
        ...(accentColor ? { accent_color: accentColor } : {})
      },
      ''
    )
  })
}
