import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Fragment, useId, useRef, useState, type ReactElement } from 'react'

import { Check, Cross, Icon, Previous, PersonAdd } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogTitle,
  Divider,
  List,
  ListItem,
  ListItemText,
  Menu,
  MenuItem,
  Radio,
  Switch,
  Typography
} from '@linagora/twake-mui'

import { type Contact } from '@/domain/contact'
import {
  canChangeRole,
  givenRoles,
  hasStaffRole,
  levelOfRole,
  permissionRoleOf,
  ROLE_ACTIONS,
  type MemberRole,
  type PermissionRole,
  type RoomMemberDetail,
  type RoomPermissions as Permissions
} from '@/domain/roomManagement'
import { useDense } from '@/ds/Density/Density'
import { DetailPage } from '@/ds/DetailPage/DetailPage'
import { FabDock } from '@/ds/FabDock/FabDock'
import { GroupLabel } from '@/ds/GroupLabel/GroupLabel'
import { IconAction } from '@/ds/IconAction/IconAction'
import { MenuButton } from '@/ds/MenuButton/MenuButton'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { PickerBody, usePickerDialog } from '@/ds/PickerBody/PickerBody'
import { roomAvatarSize } from '@/ds/RoomRow/RoomRow'
import { SearchField } from '@/ds/SearchField/SearchField'
import { Stack } from '@/ds/Stack/Stack'
import { ExpandMore } from '@/ds/icons'
import { UNFOLD } from '@/ds/motion'

import { ConfirmDialog } from './ConfirmDialog'
import { PeopleSelect, type PickedPeople } from './PeopleSelect'
import { PersonAvatar } from './PersonAvatar'
import { PickedFooter, withCount } from './PickedFooter'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import {
  actionLevelsQuery,
  chatKeys,
  membersQuery,
  permissionsQuery
} from './queries'
import { roleKey } from './roleKey'
import { useI18n } from './useI18n'

/** Applies a role: « Read only » is a level below the one that posts. */
export function useApplyRole(roomId: string) {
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

export function RoleMenu({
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
  // The creator, the user, a higher level or an invited one: fixed
  if (!canChangeRole(member, permissions, false)) {
    return (
      <Typography variant="caption" color="text.secondary">
        {t(roleKey(member, role))}
      </Typography>
    )
  }
  return (
    <>
      <MenuButton
        data-testid="role-select"
        aria-label={`${t(roleKey(member, role))} (${member.name})`}
        onClick={event => {
          setAnchor(event.currentTarget)
        }}
      >
        {t(roleKey(member, role))}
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
 * « Permissions » in the right panel (D236): every member with their role,
 * changed from a menu by who may. A role also changes from a member's
 * profile (MemberRole, D727).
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
  // The avatars of the room list, Comfortable or Compact (D328)
  const isDense = useDense()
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
  // Members and read only are given a role from « Add », never listed (D421)
  const staff = joined.filter(hasStaffRole)
  const shown = staff.filter(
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
          data-testid="permissions-search"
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
        {t('permissions.admins', { count: staff.length })}
      </GroupLabel>
      {problem ? (
        <Alert severity="error" role="alert">
          {problem}
        </Alert>
      ) : null}
      <List dense={isDense}>
        {shown.map(member => (
          <ListItem key={member.userId} divider data-testid="permission-row">
            <Stack direction="row" align="center" gap={2} grow>
              <PersonAvatar
                name={member.name}
                mxcUrl={member.avatarUrl}
                size={roomAvatarSize(0, isDense)}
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
          {/* Library Twake button (filled, medium): it floats over the list,
              which a translucent ghost let show through (the shadow is the
              dock's) */}
          <Button
            variant="contained"
            startIcon={<Icon icon={PersonAdd} size={18} />}
            data-testid="permissions-add"
            onClick={() => {
              setIsAdding(true)
            }}
          >
            {t('permissions.add')}
          </Button>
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
        data-testid="make-admin-confirm"
        open={promoting !== null}
        title={t('permissions.makeAdminTitle', { name: promoting?.name ?? '' })}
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
  const pickerDialog = usePickerDialog()
  const apply = useApplyRole(roomId)
  const { data: levels } = useQuery(actionLevelsQuery(app, accountKey, roomId))
  const [step, setStep] = useState<'pick' | 'role'>('pick')
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const [picked, setPicked] = useState<PickedPeople>(new Map())
  const [role, setRole] = useState<MemberRole>('moderator')
  const [isOpen, setIsOpen] = useState<MemberRole | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const needle = query.trim().toLowerCase()
  const candidates: Contact[] = members
    .filter(
      member =>
        needle === '' ||
        member.name.toLowerCase().includes(needle) ||
        member.userId.toLowerCase().includes(needle)
    )
    .map(member => ({
      userId: member.userId,
      displayName: member.name,
      firstName: null,
      lastName: null,
      emails: [],
      phones: [],
      avatarUrl: member.avatarUrl
    }))
  // Everyone is listed; those whose role cannot change show it, greyed
  const locked = new Map(
    members
      .filter(member => !canChangeRole(member, permissions, false))
      .map(member => [
        member.userId,
        t(roleKey(member, permissionRoleOf(member, permissions)))
      ])
  )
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
    <Dialog
      open
      fullWidth
      size="small"
      {...(step === 'pick' ? pickerDialog : {})}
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
        <IconAction
          label={t('common.close')}
          data-testid="dialog-close"
          onClick={onClose}
        >
          <Icon icon={Cross} />
        </IconAction>
      </Stack>
      <PickerBody>
        {/* twake-mui gives this body 32 px at the sides and 24 px above, none
            below: this wrapper brings the top and the bottom to 32 px */}
        <Stack data-testid="assign-roles-body" paddingY={1} paddingBottom={4}>
          {step === 'pick' ? (
            <>
              <PeopleSelect
                people={candidates}
                query={query}
                onQueryChange={setQuery}
                picked={picked}
                onChange={setPicked}
                idPrefix="assign"
                searchRef={searchRef}
                canSelectAll
                locked={locked}
                placeholder={t('permissions.searchMembers')}
              />
            </>
          ) : (
            <>
              <Stack
                direction="row"
                gap={0.5}
                paddingX={2}
                paddingY={1}
                wrap
                data-testid="assign-picked"
              >
                {[...picked].map(([userId, member]) => (
                  <Chip
                    key={userId}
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
              {roles.map((each, index) => (
                <Fragment key={each}>
                  {index > 0 ? <Divider /> : null}
                  <Stack
                    direction="row"
                    align="center"
                    gap={1}
                    paddingX={2}
                    paddingY={1}
                    data-testid="assign-role-row"
                  >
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
                      data-testid="assign-details"
                      onClick={() => {
                        setIsOpen(isOpen === each ? null : each)
                      }}
                    >
                      <Icon icon={ExpandMore} />
                    </IconAction>
                  </Stack>
                  <Collapse in={isOpen === each} {...UNFOLD} unmountOnExit>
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
                          data-testid="assign-action-switch"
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
                </Fragment>
              ))}
            </>
          )}
          {problem ? (
            <Alert severity="error" role="alert">
              {problem}
            </Alert>
          ) : null}
        </Stack>
      </PickerBody>
      {step === 'pick' ? (
        <PickedFooter
          idPrefix="assign"
          picked={picked}
          onChange={setPicked}
          searchRef={searchRef}
        >
          <Button
            variant="contained"
            data-testid="assign-next"
            disabled={picked.size === 0}
            onClick={() => {
              setStep('role')
            }}
          >
            {withCount(t('permissions.next'), picked.size)}
          </Button>
        </PickedFooter>
      ) : (
        <DialogActions>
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
        </DialogActions>
      )}
    </Dialog>
  )
}
