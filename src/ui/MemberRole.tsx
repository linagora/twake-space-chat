import { useState, type ReactElement } from 'react'

import {
  type PermissionRole,
  type RoomMemberDetail,
  type RoomPermissions as Permissions
} from '@/domain/roomManagement'

import { ConfirmDialog } from './ConfirmDialog'
import { RoleMenu, useApplyRole } from './RoomPermissions'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useI18n } from './useI18n'

/**
 * The role of one member as a menu, in a profile: the same menu and the same
 * confirmation to make an admin as « Permissions » (RoomPermissions). It
 * applies the role through `useApplyRole`; a failure goes to `onFailed`.
 *
 * Used by: ProfilePanel.
 */
export function MemberRole({
  roomId,
  member,
  members,
  permissions,
  onFailed
}: {
  roomId: string
  member: RoomMemberDetail
  /** All the members: the user's own entry tells who may hand over admin. */
  members: readonly RoomMemberDetail[]
  permissions: Permissions
  onFailed: (message: string) => void
}): ReactElement {
  const { t } = useI18n()
  const { userId } = useChatApp()
  const apply = useApplyRole(roomId)
  const [isPromoting, setIsPromoting] = useState(false)
  const change = (role: PermissionRole): void => {
    void apply(member.userId, role, permissions).then(result => {
      if (!result.ok) {
        onFailed(
          t('members.failed', { reason: describeError(t, result.error) })
        )
      }
      return result
    })
  }
  // Only a creator can take the highest role back
  const isUserCreator = members.some(
    each => each.isCreator && each.userId === userId
  )
  return (
    <>
      <RoleMenu
        member={member}
        permissions={permissions}
        onPick={role => {
          if (role === 'admin') setIsPromoting(true)
          else change(role)
        }}
      />
      <ConfirmDialog
        data-testid="make-admin-confirm"
        open={isPromoting}
        title={t('permissions.makeAdminTitle', { name: member.name })}
        text={t(
          isUserCreator
            ? 'members.makeOwnerText'
            : 'members.makeOwnerTextShared',
          { name: member.name }
        )}
        confirmLabel={t('permissions.admin')}
        onClose={() => {
          setIsPromoting(false)
        }}
        onConfirm={() => {
          change('admin')
        }}
      />
    </>
  )
}
