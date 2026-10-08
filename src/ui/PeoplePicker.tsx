import { useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Autocomplete, TextField, Typography } from '@linagora/twake-mui'

import { parseMatrixUserId } from '@/domain/roomManagement'
import { Highlight } from '@/ds/Highlight/Highlight'
import { Stack } from '@/ds/Stack/Stack'

import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

export interface PickedPerson {
  userId: string
  name: string
}

interface Option extends PickedPerson {
  avatarUrl: string | null
}

/**
 * Finds a person among the contacts of ToM, or takes a Matrix id typed in
 * full (`@name:server`): without ToM, only the latter. The letters typed show
 * in bold in the results.
 *
 * With `selected`, the picked person stays in the field until another
 * action uses it (a « Create » button), and clearing the field gives null;
 * without, each pick acts at once and the field empties.
 */
export function PeoplePicker({
  label,
  onPick,
  selected,
  'data-testid': testId
}: {
  label: string
  onPick: (person: PickedPerson | null) => void
  selected?: PickedPerson | null
  'data-testid'?: string
}): ReactElement {
  const isControlled = selected !== undefined
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const [query, setQuery] = useState('')
  const typed = parseMatrixUserId(query)
  const { data: contacts = [], isFetching } = useQuery({
    queryKey: ['contacts', accountKey, query.trim()],
    enabled: app.contacts.searchContacts !== null && query.trim().length >= 2,
    queryFn: () => app.contacts.searchContacts?.(query, 'keyboard') ?? []
  })
  const options: Option[] = [
    ...(typed && !contacts.some(contact => contact.userId === typed)
      ? [{ userId: typed, name: typed, avatarUrl: null }]
      : []),
    ...contacts.map(contact => ({
      userId: contact.userId,
      name: contact.displayName,
      avatarUrl: contact.avatarUrl
    }))
  ]

  return (
    <Autocomplete<Option>
      options={options}
      // The server filters; the list shows what it found
      filterOptions={found => found}
      getOptionLabel={option => option.name}
      isOptionEqualToValue={(option, value) => option.userId === value.userId}
      loading={isFetching}
      loadingText={t('common.loading')}
      noOptionsText={
        query.trim().length < 2 ? t('people.typeMore') : t('people.none')
      }
      inputValue={query}
      onInputChange={(_event, value) => {
        setQuery(value)
      }}
      value={selected ? { ...selected, avatarUrl: null } : null}
      onChange={(_event, option) => {
        if (!option) {
          if (isControlled) onPick(null)
          return
        }
        onPick({ userId: option.userId, name: option.name })
        if (!isControlled) setQuery('')
      }}
      renderOption={({ key: _key, ...props }, option) => (
        <li {...props} key={option.userId} data-testid="person-option">
          <PersonAvatar
            name={option.name}
            mxcUrl={option.avatarUrl}
            size={28}
          />
          {/* One block of text: the option is a flex row, whose items would
              each wrap on their own */}
          <Stack grow paddingX={1}>
            <Typography variant="body2" noWrap>
              <Highlight text={option.name} query={query} />
            </Typography>
            {option.name === option.userId ? null : (
              <Typography
                variant="caption"
                component="div"
                color="text.secondary"
                noWrap
              >
                <Highlight text={option.userId} query={query} />
              </Typography>
            )}
          </Stack>
        </li>
      )}
      renderInput={params => (
        <TextField
          {...params}
          label={label}
          size="small"
          slotProps={{
            ...params.slotProps,
            htmlInput: { ...params.slotProps.htmlInput, 'data-testid': testId }
          }}
        />
      )}
    />
  )
}
