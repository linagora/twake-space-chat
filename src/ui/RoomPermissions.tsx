import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Fragment, useId, useState, type ReactElement } from 'react'

import { Check, Icon, Previous, PersonAdd } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Checkbox,
  Chip,
  Collapse,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  ExtendableFab,
  List,
  ListItem,
  ListItemText,
  Menu,
  MenuItem,
  Radio,
  Switch,
  Typography
} from '@linagora/twake-mui'

import {
  canChangeRole,
  givenRoles,
  levelOfRole,
  permissionRoleOf,
  ROLE_ACTIONS,
  type MemberRole,
  type PermissionRole,
  type RoomMemberDetail,
  type RoomPermissions as Permissions
} from '@/domain/roomManagement'
import { DetailPage } from '@/ds/DetailPage/DetailPage'
import { FabDock } from '@/ds/FabDock/FabDock'
import { FlatDialog } from '@/ds/FlatDialog/FlatDialog'
import { GroupLabel } from '@/ds/GroupLabel/GroupLabel'
import { IconAction } from '@/ds/IconAction/IconAction'
import { MenuButton } from '@/ds/MenuButton/MenuButton'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { SearchField } from '@/ds/SearchField/SearchField'
import { Stack } from '@/ds/Stack/Stack'
import { ExpandMore } from '@/ds/icons'

import { ConfirmDialog } from './ConfirmDialog'
import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import {
  actionLevelsQuery,
  chatKeys,
  membersQuery,
  permissionsQuery
} from './queries'
import { useI18n } from './useI18n'

/** Applies a role: « Read only » is a level below the one that posts. */
function useApplyRole(roomId: string) {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  return async (
    userId: string,
    role: PermissionRole,
    permissions: Permissions
  ) => {
    const result =
      role === 'readOnly'
        ? await app.members.setMemberReadOnly(
            roomId,
            userId,
            true,
            permissions,
            'pointer'
          )
        : await app.members.setMemberRole(roomId, userId, role, 'pointer')
    void queryClient.invalidateQueries({
      queryKey: chatKeys.members(accountKey, roomId)
    })
    return result
  }
}

function RoleMenu({
  member,
  permissions,
  onPick
}: {
  member: RoomMemberDetail
  permissions: Permissions
  onPick: (role: PermissionRole) => void
}): ReactElement {
  const { t } = useI18n()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const role = permissionRoleOf(member, permissions)
  const label = member.isCreator ? 'owner' : role
  // The creator, the user, a higher level or an invited one: fixed
  if (!canChangeRole(member, permissions, false)) {
    return (
      <Typography variant="caption" color="text.secondary">
        {t(`permissions.${label}`)}
      </Typography>
    )
  }
  return (
    <>
      <MenuButton
        data-testid="role-select"
        aria-label={`${t(`permissions.${label}`)} (${member.name})`}
        onClick={event => {
          setAnchor(event.currentTarget)
        }}
      >
        {t(`permissions.${label}`)}
      </MenuButton>
      <Menu
        anchorEl={anchor}
        open={anchor !== null}
        onClose={() => {
          setAnchor(null)
        }}
      >
        {givenRoles(permissions).map(each => (
          <MenuItem
            key={each}
            data-testid={`role-${each}`}
            selected={each === role}
            onClick={() => {
              setAnchor(null)
              if (each !== role) onPick(each)
            }}
          >
            <ListItemText primary={t(`permissions.${each}`)} />
            {each === role ? <Icon icon={Check} size={16} /> : null}
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}

/**
 * « Permissions » in the right panel (Dxxx): every member with their role,
 * changed from a menu by who may. The only place where roles change.
 */
export function RoomPermissions({
  roomId,
  onBack
}: {
  roomId: string
  onBack: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const apply = useApplyRole(roomId)
  const [query, setQuery] = useState('')
  const [isAdding, setIsAdding] = useState(false)
  const [promoting, setPromoting] = useState<RoomMemberDetail | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const { data: members = [] } = useQuery(membersQuery(app, accountKey, roomId))
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  if (!permissions) return <Stack />
  const needle = query.trim().toLowerCase()
  const joined = members.filter(member => !member.isInvited)
  const shown = joined.filter(
    member =>
      needle === '' ||
      member.name.toLowerCase().includes(needle) ||
      member.userId.toLowerCase().includes(needle)
  )
  const change = (member: RoomMemberDetail, role: PermissionRole): void => {
    setProblem(null)
    void apply(member.userId, role, permissions).then(result => {
      if (!result.ok) {
        setProblem(
          t('members.failed', { reason: describeError(t, result.error) })
        )
      }
      return result
    })
  }

  return (
    <DetailPage
      data-testid="room-permissions"
      isInScroller
      header={
        <PaneHeader
          level={1}
          focusKey={`permissions-${roomId}`}
          title={t('permissions.title')}
          navigation={
            <IconAction
              label={t('common.back')}
              data-testid="permissions-back"
              onClick={onBack}
            >
              <Icon icon={Previous} />
            </IconAction>
          }
        />
      }
    >
      <Stack paddingX={2} paddingY={1}>
        <SearchField
          size="small"
          placeholder={t('members.searchContacts')}
          value={query}
          onChange={event => {
            setQuery(event.target.value)
          }}
          onClear={() => {
            setQuery('')
          }}
        />
      </Stack>
      <GroupLabel isUppercase>
        {t('permissions.admins', { count: joined.length })}
      </GroupLabel>
      {problem ? (
        <Alert severity="error" role="alert">
          {problem}
        </Alert>
      ) : null}
      <List>
        {shown.map(member => (
          <ListItem key={member.userId} divider data-testid="permission-row">
            <Stack direction="row" align="center" gap={2} grow>
              <PersonAvatar
                name={member.name}
                mxcUrl={member.avatarUrl}
                size={40}
              />
              <Stack grow>
                <Typography variant="body1" noWrap>
                  {member.name}
                </Typography>
                <Typography variant="body2" color="text.secondary" noWrap>
                  {member.userId}
                </Typography>
              </Stack>
              <RoleMenu
                member={member}
                permissions={permissions}
                onPick={role => {
                  // Only a creator can take the highest role back
                  if (role === 'admin') setPromoting(member)
                  else change(member, role)
                }}
              />
            </Stack>
          </ListItem>
        ))}
      </List>
      {permissions.canSetLevels ? (
        <FabDock>
          <ExtendableFab
            label={t('permissions.add')}
            icon={PersonAdd}
            data-testid="permissions-add"
            onClick={() => {
              setIsAdding(true)
            }}
          />
        </FabDock>
      ) : null}
      {isAdding ? (
        <AssignRolesDialog
          roomId={roomId}
          members={joined}
          permissions={permissions}
          onClose={() => {
            setIsAdding(false)
          }}
        />
      ) : null}
      <ConfirmDialog
        open={promoting !== null}
        title={t('members.makeOwnerTitle', { name: promoting?.name ?? '' })}
        text={t(
          members.find(member => member.isCreator && member.userId === userId)
            ? 'members.makeOwnerText'
            : 'members.makeOwnerTextShared',
          { name: promoting?.name ?? '' }
        )}
        confirmLabel={t('permissions.admin')}
        onClose={() => {
          setPromoting(null)
        }}
        onConfirm={() => {
          if (promoting) change(promoting, 'admin')
        }}
      />
    </DetailPage>
  )
}

/** The two steps of « Assign roles »: who, then which role. */
function AssignRolesDialog({
  roomId,
  members,
  permissions,
  onClose
}: {
  roomId: string
  members: readonly RoomMemberDetail[]
  permissions: Permissions
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const titleId = useId()
  const apply = useApplyRole(roomId)
  const { data: levels } = useQuery(actionLevelsQuery(app, accountKey, roomId))
  const [step, setStep] = useState<'pick' | 'role'>('pick')
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<ReadonlyMap<string, RoomMemberDetail>>(
    new Map()
  )
  const [role, setRole] = useState<MemberRole>('moderator')
  const [isOpen, setIsOpen] = useState<MemberRole | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const needle = query.trim().toLowerCase()
  const candidates = members.filter(
    member =>
      canChangeRole(member, permissions, false) &&
      (needle === '' ||
        member.name.toLowerCase().includes(needle) ||
        member.userId.toLowerCase().includes(needle))
  )
  const toggle = (member: RoomMemberDetail): void => {
    setPicked(current => {
      const next = new Map(current)
      if (next.has(member.userId)) next.delete(member.userId)
      else next.set(member.userId, member)
      return next
    })
  }
  const save = async (): Promise<void> => {
    setIsSaving(true)
    let failure: string | undefined
    for (const userId of picked.keys()) {
      const result = await apply(userId, role, permissions)
      if (!result.ok) failure = result.error
    }
    setIsSaving(false)
    if (failure === undefined) onClose()
    else setProblem(t('members.failed', { reason: describeError(t, failure) }))
  }
  const roles = (['moderator', 'admin'] as const).filter(
    each => levelOfRole(each) <= permissions.ownPowerLevel
  )

  return (
    <FlatDialog
      open
      fullWidth
      size="small"
      aria-labelledby={titleId}
      data-testid="assign-roles"
      onClose={onClose}
    >
      <Stack direction="row" align="center" paddingX={1}>
        {step === 'role' ? (
          <IconAction
            label={t('common.back')}
            data-testid="assign-back"
            onClick={() => {
              setStep('pick')
            }}
          >
            <Icon icon={Previous} />
          </IconAction>
        ) : null}
        <Stack grow>
          <DialogTitle id={titleId}>{t('permissions.assign')}</DialogTitle>
        </Stack>
      </Stack>
      <DialogContent dividers>
        {step === 'pick' ? (
          <>
            <SearchField
              size="small"
              placeholder={t('permissions.searchMembers')}
              value={query}
              onChange={event => {
                setQuery(event.target.value)
              }}
              onClear={() => {
                setQuery('')
              }}
            />
            {picked.size > 0 ? (
              <Stack direction="row" gap={0.5} paddingY={1} wrap>
                {[...picked.values()].map(member => (
                  <Chip
                    key={member.userId}
                    size="small"
                    label={member.name}
                    onDelete={() => {
                      toggle(member)
                    }}
                  />
                ))}
              </Stack>
            ) : null}
            <GroupLabel isUppercase>
              {t('permissions.membersOfGroup', { count: candidates.length })}
            </GroupLabel>
            <List data-testid="assign-candidates">
              {candidates.map(member => {
                const labelId = `${titleId}-${member.userId}`
                return (
                  <ListItem key={member.userId} disablePadding divider>
                    <Stack
                      component="label"
                      direction="row"
                      align="center"
                      gap={1}
                      paddingY={0.5}
                      grow
                    >
                      <Checkbox
                        checked={picked.has(member.userId)}
                        onChange={() => {
                          toggle(member)
                        }}
                        slotProps={{ input: { 'aria-labelledby': labelId } }}
                      />
                      <PersonAvatar
                        name={member.name}
                        mxcUrl={member.avatarUrl}
                        size={40}
                      />
                      <Stack grow paddingX={1}>
                        <Typography id={labelId} variant="body1" noWrap>
                          {member.name}
                        </Typography>
                        <Typography
                          variant="body2"
                          color="text.secondary"
                          noWrap
                        >
                          {member.userId}
                        </Typography>
                      </Stack>
                    </Stack>
                  </ListItem>
                )
              })}
            </List>
          </>
        ) : (
          <>
            <Stack direction="row" gap={0.5} paddingY={1} wrap>
              {[...picked.values()].map(member => (
                <Chip
                  key={member.userId}
                  size="small"
                  label={member.name}
                  avatar={
                    <PersonAvatar
                      name={member.name}
                      mxcUrl={member.avatarUrl}
                      size={20}
                    />
                  }
                />
              ))}
            </Stack>
            <GroupLabel>{t('permissions.selectRole')}</GroupLabel>
            {roles.map(each => (
              <Fragment key={each}>
                <Stack direction="row" align="center" gap={1}>
                  <Radio
                    checked={role === each}
                    value={each}
                    slotProps={{
                      input: {
                        'aria-label': t(`permissions.${each}`),
                        'data-testid': `assign-${each}`
                      } as object
                    }}
                    onChange={() => {
                      setRole(each)
                    }}
                  />
                  <Stack grow>
                    <Typography variant="body1">
                      {t(`permissions.${each}`)}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {t(`permissions.${each}Help`)}
                    </Typography>
                  </Stack>
                  <IconAction
                    label={t('permissions.details', {
                      role: t(`permissions.${each}`)
                    })}
                    aria-expanded={isOpen === each}
                    onClick={() => {
                      setIsOpen(isOpen === each ? null : each)
                    }}
                  >
                    <Icon icon={ExpandMore} />
                  </IconAction>
                </Stack>
                <Collapse in={isOpen === each} unmountOnExit>
                  {/* What the role can do in this room: its thresholds, read only */}
                  {ROLE_ACTIONS[each].map(action => (
                    <Stack
                      key={action}
                      direction="row"
                      align="center"
                      paddingX={6}
                    >
                      <Stack grow>
                        <Typography variant="body2">
                          {t(`permissions.action.${action}`)}
                        </Typography>
                      </Stack>
                      <Switch
                        size="small"
                        readOnly
                        disabled
                        checked={
                          levels !== undefined &&
                          levelOfRole(each) >= levels[action]
                        }
                        slotProps={{
                          input: {
                            'aria-label': t(`permissions.action.${action}`)
                          }
                        }}
                      />
                    </Stack>
                  ))}
                </Collapse>
                <Divider />
              </Fragment>
            ))}
          </>
        )}
        {problem ? (
          <Alert severity="error" role="alert">
            {problem}
          </Alert>
        ) : null}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        {step === 'pick' ? (
          <Button
            variant="contained"
            data-testid="assign-next"
            disabled={picked.size === 0}
            onClick={() => {
              setStep('role')
            }}
          >
            {t('permissions.next')}
          </Button>
        ) : (
          <Button
            variant="contained"
            data-testid="assign-done"
            disabled={isSaving}
            onClick={() => {
              void save()
            }}
          >
            {t('permissions.done')}
          </Button>
        )}
      </DialogActions>
    </FlatDialog>
  )
}
