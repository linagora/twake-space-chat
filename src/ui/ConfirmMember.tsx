import { type ReactElement } from 'react'

import { type RoomMemberDetail } from '@/domain/roomManagement'

import { ConfirmDialog } from './ConfirmDialog'
import { useI18n } from './useI18n'

const CONFIRM_KEYS = {
  ban: {
    title: 'members.banTitle',
    text: 'members.banText',
    confirm: 'members.ban',
    testId: 'ban-member-confirm'
  },
  remove: {
    title: 'members.removeTitle',
    text: 'members.removeText',
    confirm: 'members.removeConfirm',
    testId: 'remove-member-confirm'
  }
} as const

/**
 * Asks before banning or removing `member`; closed without one.
 * Used by: RoomMembers.
 */
export function ConfirmMember({
  action,
  member,
  onClose,
  onConfirm
}: {
  action: keyof typeof CONFIRM_KEYS
  member: RoomMemberDetail | null
  onClose: () => void
  onConfirm: (member: RoomMemberDetail) => void
}): ReactElement {
  const { t } = useI18n()
  const keys = CONFIRM_KEYS[action]
  return (
    <ConfirmDialog
      data-testid={keys.testId}
      open={member !== null}
      title={t(keys.title, { name: member?.name ?? '' })}
      text={t(keys.text)}
      confirmLabel={t(keys.confirm)}
      onClose={onClose}
      onConfirm={() => {
        if (member) onConfirm(member)
      }}
    />
  )
}
