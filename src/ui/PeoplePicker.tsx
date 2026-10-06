import { useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Autocomplete, TextField } from '@linagora/twake-mui'

import { parseMatrixUserId } from '@/domain/roomManagement'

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
 * full (`@name:server`): without ToM, only the latter.
 */
export function PeoplePicker({
  label,
  onPick,
  'data-testid': testId
}: {
  label: string
  onPick: (person: PickedPerson) => void
  'data-testid'?: string
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const [query, setQuery] = useState('')
  const typed = parseMatrixUserId(query)
  const { data: contacts = [], isFetching } = useQuery({
    queryKey: ['contacts', accountKey, query.trim()],
    enabled: app.searchContacts !== null && query.trim().length >= 2,
    queryFn: () => app.searchContacts?.(query, 'keyboard') ?? []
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
      value={null}
      onChange={(_event, option) => {
        if (!option) return
        onPick({ userId: option.userId, name: option.name })
        setQuery('')
      }}
      renderOption={({ key: _key, ...props }, option) => (
        <li {...props} key={option.userId} data-testid="person-option">
          <PersonAvatar
            name={option.name}
            mxcUrl={option.avatarUrl}
            size={28}
          />
          &nbsp;{option.name}
          {option.name === option.userId ? '' : ` · ${option.userId}`}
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
