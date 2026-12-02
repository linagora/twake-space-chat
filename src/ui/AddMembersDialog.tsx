import { useQuery } from '@tanstack/react-query'
import { useId, useRef, useState, type ReactElement } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Button, Dialog, DialogTitle, Typography } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { PickerBody, usePickerDialog } from '@/ds/PickerBody/PickerBody'
import { Stack } from '@/ds/Stack/Stack'

import { InviteRoles, type InviteRole } from './InviteRoles'
import { PeopleSelect, type PickedPeople } from './PeopleSelect'
import { PickedFooter, withCount } from './PickedFooter'
import { useChatApp } from './chatAppContext'
import { invitePeople } from './invitePeople'
import { chatViewQuery } from './queries'
import { showActionFailed } from './toasts'
import { useAddCandidates } from './useAddCandidates'
import { useI18n } from './useI18n'

/**
 * « Add members »: the shared `PeopleSelect` over the contacts of the user
 * (their address book, then the directory of ToM once two letters are
 * typed) and the members of the space, listed at once; a Matrix id typed in
 * full is offered too. The people checked are invited together.
 */
export function AddMembersDialog({
  roomId,
  spaceId,
  memberIds,
  isBroadcast = false,
  canSetLevels = false,
  ownPowerLevel,
  onClose,
  onInvited
}: {
  roomId: string
  /** The space the room is in: its members are offered with the contacts. */
  spaceId?: string
  /** Already in the room, or invited: not offered. */
  memberIds: ReadonlySet<string>
  /** A feed: « Invite readers ». */
  isBroadcast?: boolean
  /** Who may change levels also picks a role per person, in a feed. */
  canSetLevels?: boolean
  /** Own power level: the roles offered stop there. */
  ownPowerLevel?: number
  onClose: () => void
  onInvited: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const titleId = useId()
  const pickerDialog = usePickerDialog()
  const [query, setQuery] = useState('')
  // Kept across searches: a person checked stays checked
  const [checked, setChecked] = useState<PickedPeople>(new Map())
  const searchRef = useRef<HTMLInputElement>(null)
  const { data: view } = useQuery(chatViewQuery(app, accountKey, roomId))
  const [isInviting, setIsInviting] = useState(false)
  const [roles, setRoles] = useState<ReadonlyMap<string, InviteRole>>(new Map())
  const hasRoles = isBroadcast && canSetLevels
  const { candidates, recent, locked } = useAddCandidates(
    query,
    checked,
    memberIds,
    roomId,
    spaceId
  )

  const invite = async (): Promise<void> => {
    setIsInviting(true)
    const { failed, reason, levelError } = await invitePeople(
      app,
      roomId,
      [...checked.keys()],
      hasRoles ? roles : new Map()
    )
    setIsInviting(false)
    onInvited()
    if (failed.length === 0) {
      onClose()
      if (levelError !== undefined) showActionFailed(t, levelError)
      return
    }
    // Those invited leave the list; those who failed stay checked
    setChecked(
      current =>
        new Map([...current].filter(([userId]) => failed.includes(userId)))
    )
    showActionFailed(t, reason)
  }

  return (
    <Dialog
      data-testid="add-members-dialog"
      open
      fullWidth
      {...pickerDialog}
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <Stack direction="row" align="center" paddingX={1}>
        <Stack grow>
          {/* A div holding the heading and the room line, so that both share
              the padding of the title at every width */}
          <DialogTitle component="div">
            <Typography id={titleId} variant="inherit" component="h2">
              {t(isBroadcast ? 'members.inviteReaders' : 'members.add')}
            </Typography>
            {view ? (
              <Typography
                variant="body2"
                color="text.secondary"
                data-testid="add-members-room"
              >
                {view.info.name} ·{' '}
                {t('info.members', { smart_count: view.info.memberCount })}
              </Typography>
            ) : null}
          </DialogTitle>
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
        <PeopleSelect
          people={candidates}
          recent={recent}
          query={query}
          onQueryChange={setQuery}
          picked={checked}
          onChange={setChecked}
          allowTypedId
          searchRef={searchRef}
          locked={locked}
          noMatchHint={t('members.typeFullId')}
          idPrefix="add-member"
          placeholder={t('members.searchContacts')}
        />
        {hasRoles ? (
          <InviteRoles
            picked={checked}
            roles={roles}
            ownPowerLevel={ownPowerLevel}
            onChange={(userId, role) => {
              setRoles(current => new Map(current).set(userId, role))
            }}
          />
        ) : null}
      </PickerBody>
      <PickedFooter
        idPrefix="add-member"
        picked={checked}
        onChange={setChecked}
        searchRef={searchRef}
      >
        <Button
          variant="contained"
          data-testid="add-members-submit"
          disabled={checked.size === 0 || isInviting}
          onClick={() => {
            void invite()
          }}
        >
          {withCount(
            t(
              isBroadcast ? 'members.inviteReadersSubmit' : 'members.addSubmit'
            ),
            checked.size
          )}
        </Button>
      </PickedFooter>
    </Dialog>
  )
}
