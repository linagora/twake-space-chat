import { useQuery } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle
} from '@linagora/twake-mui'

import { type Contact } from '@/domain/contact'
import { normalizeForSearch } from '@/domain/search'
import { IconAction } from '@/ds/IconAction/IconAction'
import { Stack } from '@/ds/Stack/Stack'

import { PeopleSelect, type PickedPeople } from './PeopleSelect'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { membersQuery } from './queries'
import { useContactChoices, useRecentPeople } from './useContactChoices'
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
  onClose,
  onInvited
}: {
  roomId: string
  /** The space the room is in: its members are offered with the contacts. */
  spaceId?: string
  /** Already in the room, or invited: not offered. */
  memberIds: ReadonlySet<string>
  onClose: () => void
  onInvited: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const titleId = useId()
  const [query, setQuery] = useState('')
  // Kept across searches: a person checked stays checked
  const [checked, setChecked] = useState<PickedPeople>(new Map())
  const [isInviting, setIsInviting] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const contacts = useContactChoices(query)
  // The members of the space, already known to the client: no search needed
  const { data: spaceMembers = [] } = useQuery({
    ...membersQuery(app, accountKey, spaceId ?? ''),
    enabled: spaceId !== undefined
  })
  const needle = normalizeForSearch(query.trim())
  const fromSpace: Contact[] = spaceMembers
    .filter(
      member =>
        !member.isInvited &&
        !member.isBot &&
        normalizeForSearch(
          `${member.name} ${member.matrixName ?? ''} ${member.userId}`
        ).includes(needle)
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
  const people = [...contacts]
  for (const person of fromSpace) {
    if (!people.some(each => each.userId === person.userId)) people.push(person)
  }
  // Those checked stay listed even when the search no longer finds them
  for (const [userId, person] of checked) {
    if (!people.some(each => each.userId === userId)) {
      people.push({
        userId,
        displayName: person.name,
        firstName: null,
        lastName: null,
        emails: [],
        phones: [],
        avatarUrl: person.avatarUrl
      })
    }
  }
  const candidates = people.filter(person => !memberIds.has(person.userId))
  const recent = useRecentPeople().filter(
    person => !memberIds.has(person.userId)
  )

  const invite = async (): Promise<void> => {
    setIsInviting(true)
    setProblem(null)
    const failed: string[] = []
    let reason: string | undefined
    for (const userId of checked.keys()) {
      const result = await app.members.inviteMember(roomId, userId, 'pointer')
      if (!result.ok) {
        failed.push(userId)
        reason = result.error
      }
    }
    setIsInviting(false)
    onInvited()
    if (failed.length === 0) {
      onClose()
      return
    }
    // Those invited leave the list; those who failed stay checked
    setChecked(
      current =>
        new Map([...current].filter(([userId]) => failed.includes(userId)))
    )
    setProblem(t('members.failed', { reason: describeError(t, reason) }))
  }

  return (
    <Dialog
      data-testid="add-members-dialog"
      open
      fullWidth
      size="small"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <Stack direction="row" align="center" paddingX={1}>
        <Stack grow textAlign="center">
          <DialogTitle id={titleId}>{t('members.add')}</DialogTitle>
        </Stack>
        <IconAction
          label={t('common.close')}
          data-testid="dialog-close"
          onClick={onClose}
        >
          <Icon icon={Cross} />
        </IconAction>
      </Stack>
      <DialogContent dividers>
        <PeopleSelect
          people={candidates}
          recent={recent}
          query={query}
          onQueryChange={setQuery}
          picked={checked}
          onChange={setChecked}
          allowTypedId
          idPrefix="add-member"
          placeholder={t('members.searchContacts')}
        />
        {problem ? (
          <Alert severity="error" role="alert">
            {problem}
          </Alert>
        ) : null}
      </DialogContent>
      <DialogActions>
        <Button
          variant="contained"
          data-testid="add-members-submit"
          disabled={checked.size === 0 || isInviting}
          onClick={() => {
            void invite()
          }}
        >
          {t('members.addSubmit')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
