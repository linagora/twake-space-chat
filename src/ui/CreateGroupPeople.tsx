import { useState, type ReactElement } from 'react'

import {
  Button,
  Chip,
  List,
  ListItem,
  ListItemAvatar,
  ListItemButton,
  ListItemText
} from '@linagora/twake-mui'

import { CheckCircle } from '@/ds/CheckCircle/CheckCircle'
import { Highlight } from '@/ds/Highlight/Highlight'
import { SearchField } from '@/ds/SearchField/SearchField'
import { Stack } from '@/ds/Stack/Stack'

import { PersonAvatar } from './PersonAvatar'
import { useContactChoices } from './useContactChoices'
import { useI18n } from './useI18n'

/** The people picked for a new group: user id to name. */
export type PickedPeople = ReadonlyMap<string, string>

/**
 * The first step of a new group (D187): a search, the people picked as
 * chips, a checkbox list, « Next ». Nobody picked is allowed: the group
 * starts with its creator and people join later.
 */
export function CreateGroupPeople({
  picked,
  onChange,
  onNext
}: {
  picked: PickedPeople
  onChange: (picked: PickedPeople) => void
  onNext: () => void
}): ReactElement {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const choices = useContactChoices(query).sort((a, b) =>
    a.displayName.localeCompare(b.displayName, undefined, {
      sensitivity: 'base'
    })
  )
  const toggle = (userId: string, name: string): void => {
    const next = new Map(picked)
    if (!next.delete(userId)) next.set(userId, name)
    onChange(next)
  }

  return (
    <Stack gap={1.5} data-testid="create-group-people">
      <SearchField
        size="small"
        placeholder={t('rooms.search')}
        value={query}
        onChange={event => {
          setQuery(event.target.value)
        }}
        onClear={() => {
          setQuery('')
        }}
        componentsProps={{
          inputBase: { inputProps: { 'data-testid': 'create-people-search' } }
        }}
      />
      {picked.size > 0 ? (
        <Stack direction="row" gap={0.5} wrap>
          {[...picked].map(([userId, name]) => (
            <Chip
              key={userId}
              label={name}
              data-testid="create-picked"
              onDelete={() => {
                toggle(userId, name)
              }}
            />
          ))}
        </Stack>
      ) : null}
      <List dense>
        {choices.map(contact => (
          <ListItem key={contact.userId} disablePadding>
            <ListItemButton
              data-testid="create-people-option"
              role="checkbox"
              aria-checked={picked.has(contact.userId)}
              onClick={() => {
                toggle(contact.userId, contact.displayName)
              }}
            >
              <CheckCircle isChecked={picked.has(contact.userId)} />
              <ListItemAvatar>
                <PersonAvatar
                  name={contact.displayName}
                  mxcUrl={contact.avatarUrl}
                  size={40}
                />
              </ListItemAvatar>
              <ListItemText
                primary={<Highlight text={contact.displayName} query={query} />}
              />
            </ListItemButton>
          </ListItem>
        ))}
      </List>
      <Stack direction="row" justify="end">
        <Button
          variant="contained"
          data-testid="create-group-next"
          onClick={onNext}
        >
          {t('create.next')}
        </Button>
      </Stack>
    </Stack>
  )
}
