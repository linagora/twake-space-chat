import { useQuery } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Checkbox,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  ListItem,
  Typography
} from '@linagora/twake-mui'

import { parseMatrixUserId } from '@/domain/roomManagement'
import { FlatDialog } from '@/ds/FlatDialog/FlatDialog'
import { Highlight } from '@/ds/Highlight/Highlight'
import { IconAction } from '@/ds/IconAction/IconAction'
import { SearchField } from '@/ds/SearchField/SearchField'
import { Stack } from '@/ds/Stack/Stack'

import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { membersQuery } from './queries'
import { useI18n } from './useI18n'

interface Candidate {
  userId: string
  name: string
  avatarUrl: string | null
  email: string | null
}

/**
 * « Add members », as the Flutter Twake Chat: the contacts of ToM found as
 * the user types (or a Matrix id typed in full), checked one by one, invited
 * together.
 */
export function AddMembersDialog({
  roomId,
  spaceId,
  memberIds,
  onClose,
  onInvited
}: {
  roomId: string
  /** The space the room is in: its members are offered before any typing. */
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
  const [checked, setChecked] = useState<ReadonlyMap<string, Candidate>>(
    new Map()
  )
  const [isInviting, setIsInviting] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const needle = query.trim()
  const { data: contacts = [], isFetching } = useQuery({
    queryKey: ['contacts', accountKey, needle],
    enabled: app.contacts.searchContacts !== null && needle.length >= 2,
    queryFn: () => app.contacts.searchContacts?.(needle, 'keyboard') ?? []
  })
  // The members of the space, already known to the client: no search needed
  const { data: spaceMembers = [] } = useQuery({
    ...membersQuery(app, accountKey, spaceId ?? ''),
    enabled: spaceId !== undefined
  })
  const typed = parseMatrixUserId(needle)
  const suggested: Candidate[] = spaceMembers
    .filter(member => !member.isInvited && !member.isBot)
    .map(member => ({
      userId: member.userId,
      name: member.name,
      avatarUrl: member.avatarUrl,
      email: null
    }))
  const found: Candidate[] =
    needle.length < 2
      ? suggested
      : [
          ...(typed && !contacts.some(contact => contact.userId === typed)
            ? [{ userId: typed, name: typed, avatarUrl: null, email: null }]
            : []),
          ...contacts.map(contact => ({
            userId: contact.userId,
            name: contact.displayName,
            avatarUrl: contact.avatarUrl,
            email: contact.emails[0] ?? null
          }))
        ]
  // The people checked first, then what the search found
  const candidates = [
    ...checked.values(),
    ...found.filter(person => !checked.has(person.userId))
  ].filter(person => !memberIds.has(person.userId))

  const toggle = (person: Candidate): void => {
    setChecked(current => {
      const next = new Map(current)
      if (next.has(person.userId)) next.delete(person.userId)
      else next.set(person.userId, person)
      return next
    })
  }
  const invite = async (): Promise<void> => {
    setIsInviting(true)
    setProblem(null)
    const failed: string[] = []
    let reason: string | undefined
    for (const person of checked.values()) {
      const result = await app.members.inviteMember(
        roomId,
        person.userId,
        'pointer'
      )
      if (!result.ok) {
        failed.push(person.userId)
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
    <FlatDialog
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
        <IconAction label={t('common.close')} onClick={onClose}>
          <Icon icon={Cross} />
        </IconAction>
      </Stack>
      <DialogContent dividers>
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
        {candidates.length === 0 ? (
          <Stack paddingY={2}>
            <Typography
              variant="body2"
              color="text.secondary"
              data-testid="add-members-hint"
            >
              {needle.length < 2
                ? t('people.typeMore')
                : isFetching
                  ? t('common.loading')
                  : t('people.none')}
            </Typography>
          </Stack>
        ) : (
          <List data-testid="add-members-list">
            {candidates.map(person => {
              const labelId = `${titleId}-${person.userId}`
              return (
                <ListItem key={person.userId} disablePadding divider>
                  {/* A label around the box: the whole row checks it, and
                      the box is the one control of the row */}
                  <Stack
                    component="label"
                    direction="row"
                    align="center"
                    gap={1}
                    paddingY={1}
                    grow
                    data-testid="add-member-option"
                  >
                    <Checkbox
                      checked={checked.has(person.userId)}
                      onChange={() => {
                        toggle(person)
                      }}
                      slotProps={{
                        input: { 'aria-labelledby': labelId }
                      }}
                    />
                    <PersonAvatar
                      name={person.name}
                      mxcUrl={person.avatarUrl}
                      size={48}
                    />
                    <Stack grow paddingX={1}>
                      <Typography id={labelId} variant="body1" noWrap>
                        <Highlight text={person.name} query={needle} />
                      </Typography>
                      {person.name === person.userId ? null : (
                        <Typography
                          variant="body2"
                          color="text.secondary"
                          noWrap
                        >
                          <Highlight text={person.userId} query={needle} />
                        </Typography>
                      )}
                      {person.email ? (
                        <Typography
                          variant="body2"
                          color="text.secondary"
                          noWrap
                        >
                          {person.email}
                        </Typography>
                      ) : null}
                    </Stack>
                  </Stack>
                </ListItem>
              )
            })}
          </List>
        )}
        {problem ? (
          <Alert severity="error" role="alert">
            {problem}
          </Alert>
        ) : null}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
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
    </FlatDialog>
  )
}
