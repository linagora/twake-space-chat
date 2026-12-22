import { type Room } from '@/domain/room'
import { type RoomCardAction } from '@/domain/roomLinkCard'
import { type RoomPreview } from '@/domain/roomManagement'

import { type useI18n } from './useI18n'

type Kind = 'channel' | 'space' | 'broadcast'

function kindOfListed(room: Room): Kind {
  if (room.isSpace) return 'space'
  return room.isPage === true || room.kind === 'broadcast'
    ? 'broadcast'
    : 'channel'
}

export interface Facts {
  name: string
  avatarUrl: string | null
  kind: Kind | null
  memberCount: number | null
  topic: string | null
}

export function factsOf(
  room: Room | undefined,
  preview: RoomPreview | null | undefined
): Facts | null {
  if (room) {
    return {
      name: room.name,
      avatarUrl: room.avatarUrl ?? null,
      kind: kindOfListed(room),
      memberCount: null,
      topic: null
    }
  }
  return preview
    ? {
        name: preview.name,
        avatarUrl: preview.avatarUrl,
        kind: preview.kind,
        memberCount: preview.memberCount,
        topic: preview.topic
      }
    : null
}

type Translate = ReturnType<typeof useI18n>['t']

export function detailsOf(
  t: Translate,
  facts: Facts | null,
  action: RoomCardAction
): string {
  if (!facts) {
    return t(`chat.roomCard.${action === 'view' ? 'linkHint' : 'privateHint'}`)
  }
  if (!facts.kind) return ''
  const kind = t(`chat.roomCard.${facts.kind}`)
  return facts.memberCount === null
    ? kind
    : `${kind} · ${t('chat.roomCard.members', { smart_count: facts.memberCount })}`
}

export function actionOf(
  t: Translate,
  action: RoomCardAction
): { actionLabel: string | undefined } {
  const key: Record<RoomCardAction, string | null> = {
    open: 'open',
    join: 'join',
    ask: 'ask',
    asked: 'asked',
    view: 'view',
    none: null
  }
  const word = key[action]
  return { actionLabel: word ? t(`chat.roomCard.${word}`) : undefined }
}

export function nameOf(
  t: Translate,
  facts: Facts | null,
  action: RoomCardAction
): string {
  return (
    facts?.name ?? t(`chat.roomCard.${action === 'view' ? 'link' : 'private'}`)
  )
}
