import { type ReactElement } from 'react'

import { MenuItem, Select, Typography } from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { type PickedPeople } from './PeopleSelect'
import { useI18n } from './useI18n'

/** What a person invited to a feed can be: Reader writes no level. */
export type InviteRole = 'reader' | 'moderator' | 'admin'

const ROLES: readonly InviteRole[] = ['reader', 'moderator', 'admin']

/**
 * One role choice per person checked in « Invite readers »: a controlled
 * Select each, Reader first (the default level, nothing to save).
 *
 * Used by: AddMembersDialog, in a feed, for who may change levels.
 */
export function InviteRoles({
  picked,
  roles,
  onChange
}: {
  picked: PickedPeople
  /** A person absent from the map is a Reader. */
  roles: ReadonlyMap<string, InviteRole>
  onChange: (userId: string, role: InviteRole) => void
}): ReactElement {
  const { t } = useI18n()
  return (
    <Stack gap={1} paddingY={1}>
      {[...picked].map(([userId, person]) => (
        <Stack key={userId} direction="row" align="center" gap={1}>
          <Stack grow>
            <Typography noWrap>{person.name}</Typography>
          </Stack>
          <Select
            size="small"
            value={roles.get(userId) ?? 'reader'}
            slotProps={{
              input: {
                'aria-label': t('members.roleOf', { name: person.name })
              }
            }}
            SelectDisplayProps={{
              'aria-label': t('members.roleOf', { name: person.name })
            }}
            onChange={event => {
              onChange(userId, event.target.value)
            }}
          >
            {ROLES.map(role => (
              <MenuItem key={role} value={role}>
                {t(
                  role === 'reader'
                    ? 'members.roleReader'
                    : `permissions.${role}`
                )}
              </MenuItem>
            ))}
          </Select>
        </Stack>
      ))}
    </Stack>
  )
}
