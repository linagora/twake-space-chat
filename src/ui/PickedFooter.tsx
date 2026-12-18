import { type ReactElement, type ReactNode, type RefObject } from 'react'

import { Button } from '@linagora/twake-mui'

import { PickedStrip } from '@/ds/PickedStrip/PickedStrip'
import { Stack } from '@/ds/Stack/Stack'

import { type PickedPeople } from './PeopleSelect'
import { PersonAvatar } from './PersonAvatar'
import { inputOf } from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

function shortName(name: string): string {
  const word = name.trim().split(/\s+/)[0] ?? ''
  return word.startsWith('@') ? (word.slice(1).split(':')[0] ?? word) : word
}

export function withCount(label: string, count: number): string {
  return count === 0 ? label : `${label} (${String(count)})`
}

export function PickedFooter({
  idPrefix,
  picked,
  onChange,
  searchRef,
  children
}: {
  idPrefix: string
  picked: PickedPeople
  onChange: (picked: PickedPeople) => void
  searchRef: RefObject<HTMLInputElement | null>
  children?: ReactNode
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  return (
    <Stack
      data-testid={`${idPrefix}-footer`}
      paddingY={picked.size === 0 && !children ? 0 : 1}
      gap={1}
    >
      <PickedStrip
        testId={`${idPrefix}-picked`}
        items={[...picked].map(([userId, person]) => ({
          id: userId,
          label: shortName(person.name),
          fullName: person.name,
          removeLabel: t('create.removePicked', { name: person.name }),
          avatar: (
            <PersonAvatar
              name={person.name}
              mxcUrl={person.avatarUrl}
              size={24}
            />
          )
        }))}
        onRemove={(userId, event) => {
          app.tracking.analytics.track({
            name: 'picked_person_removed',
            input: inputOf(event.nativeEvent)
          })
          onChange(new Map([...picked].filter(([id]) => id !== userId)))
          searchRef.current?.focus()
        }}
      />
      {picked.size === 0 && !children ? null : (
        <Stack
          direction="row"
          justify="space-between"
          align="center"
          paddingX={2}
        >
          {picked.size === 0 ? (
            <span />
          ) : (
            <Button
              size="small"
              data-testid={`${idPrefix}-deselect-all`}
              onClick={() => {
                onChange(new Map())
                searchRef.current?.focus()
              }}
            >
              {t('create.deselectAll')}
            </Button>
          )}
          {children}
        </Stack>
      )}
    </Stack>
  )
}
