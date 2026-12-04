import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  Typography
} from '@linagora/twake-mui'

import { type Contact } from '@/domain/contact'
import {
  canTakeOwnership,
  permissionRoleOf,
  type RoomPermissions
} from '@/domain/roomManagement'
import { Stack } from '@/ds/Stack/Stack'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { ConfirmDialog } from './ConfirmDialog'
import { PeopleSelect, type PickedPeople } from './PeopleSelect'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { chatKeys, membersQuery } from './queries'
import { roleKey } from './roleKey'
import { useI18n } from './useI18n'

/**
 * « Transfer ownership » (D95) or « Add an owner » (room v12) from « Edit »
 * (D346): one member picked among those who may take it, then confirmed.
 */
export function RoomOwnershipDialog({
  roomId,
  action,
  permissions,
  onClose
}: {
  roomId: string
  action: 'transfer' | 'addOwner'
  permissions: RoomPermissions
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const queryClient = useQueryClient()
  const titleId = useId()
  const { data: members = [] } = useQuery(membersQuery(app, accountKey, roomId))
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<PickedPeople>(new Map())
  const [isConfirming, setIsConfirming] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const needle = query.trim().toLowerCase()
  const candidates = members.filter(
    member =>
      !member.isInvited &&
      member.userId !== userId &&
      (needle === '' ||
        member.name.toLowerCase().includes(needle) ||
        member.userId.toLowerCase().includes(needle))
  )
  // Nobody else in the room: say so rather than show an empty area
  const isAlone = candidates.length === 0 && needle === ''
  const people: Contact[] = candidates.map(member => ({
    userId: member.userId,
    displayName: member.name,
    firstName: null,
    lastName: null,
    emails: [],
    phones: [],
    avatarUrl: member.avatarUrl
  }))
  // Those who cannot take it (already owners) show their role, greyed
  const locked = new Map(
    candidates
      .filter(member => !canTakeOwnership(member, permissions, false))
      .map(member => [
        member.userId,
        t(roleKey(member, permissionRoleOf(member, permissions)))
      ])
  )
  const [targetId, target] = [...picked][0] ?? []
  const name = target?.name ?? ''
  const isCreator = members.some(
    member => member.isCreator && member.userId === userId
  )
  const confirm = async (): Promise<void> => {
    if (!targetId) return
    // The confirmation closes first: the picker waits, its button off
    setIsSaving(true)
    const result =
      action === 'transfer'
        ? await app.members.transferOwnership(roomId, targetId, 'pointer')
        : await app.members.setMemberRole(roomId, targetId, 'admin', 'pointer')
    void queryClient.invalidateQueries({
      queryKey: chatKeys.members(accountKey, roomId)
    })
    void queryClient.invalidateQueries({
      queryKey: chatKeys.permissions(accountKey, roomId)
    })
    setIsSaving(false)
    if (result.ok) onClose()
    else {
      setProblem(
        t('members.failed', { reason: describeError(t, result.error) })
      )
    }
  }

  if (isConfirming) {
    return action === 'transfer' ? (
      <ConfirmDialog
        data-testid="transfer-ownership-confirm"
        open
        title={t('members.transferTitle', { name })}
        text={t('members.transferText', { name })}
        confirmLabel={t('members.transferConfirm')}
        onClose={() => {
          setIsConfirming(false)
        }}
        onConfirm={() => {
          void confirm()
        }}
      />
    ) : (
      <ConfirmDialog
        data-testid="make-owner-confirm"
        open
        confirmColor="primary"
        title={t('members.makeOwnerTitle', { name })}
        text={t(
          isCreator ? 'members.makeOwnerText' : 'members.makeOwnerTextShared',
          { name }
        )}
        confirmLabel={t('permissions.admin')}
        onClose={() => {
          setIsConfirming(false)
        }}
        onConfirm={() => {
          void confirm()
        }}
      />
    )
  }
  return (
    <Dialog
      open
      fullWidth
      size="small"
      aria-labelledby={titleId}
      data-testid="ownership-dialog"
      onClose={onClose}
    >
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {t(
          action === 'transfer'
            ? 'members.transferOwnership'
            : 'members.addOwner'
        )}
      </ClosableDialogTitle>
      <DialogContent>
        <PeopleSelect
          isSingle
          people={people}
          query={query}
          onQueryChange={setQuery}
          picked={picked}
          idPrefix="ownership"
          locked={locked}
          placeholder={t('permissions.searchMembers')}
          onChange={next => {
            setProblem(null)
            setPicked(next)
          }}
        />
        {isAlone ? (
          <Stack padding={2}>
            <Typography variant="body2" color="text.secondary">
              {t('permissions.noOtherMembers')}
            </Typography>
          </Stack>
        ) : null}
        {problem ? (
          <Alert severity="error" role="alert">
            {problem}
          </Alert>
        ) : null}
      </DialogContent>
      <DialogActions>
        <Button
          variant="contained"
          data-testid="ownership-next"
          disabled={!targetId || isSaving}
          onClick={() => {
            setIsConfirming(true)
          }}
        >
          {t('permissions.next')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
