import { type ReactElement, type ReactNode, type RefObject } from 'react'

import { Button } from '@linagora/twake-mui'

import { PickedStrip } from '@/ds/PickedStrip/PickedStrip'
import { Stack } from '@/ds/Stack/Stack'

import { type PickedPeople } from './PeopleSelect'
import { PersonAvatar } from './PersonAvatar'
import { inputOf } from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/** What shows in a pill: the first word of the name, or the localpart of an id. */
function shortName(name: string): string {
  const word = name.trim().split(/\s+/)[0] ?? ''
  return word.startsWith('@') ? (word.slice(1).split(':')[0] ?? word) : word
}

/** The label of an action over several people: « Add », then « Add (3) ». */
export function withCount(label: string, count: number): string {
  return count === 0 ? label : `${label} (${String(count)})`
}

/**
 * The people picked in `PeopleSelect`, over the action button of the screen
 * (« Add », « Next »): one line of pills, each removing its person, and
 * « Clear all » once somebody is picked. It sits outside the scroller of the
 * list, so that the first pick moves no row.
 *
 * With `children` (the action button of a dialog) « Clear all » sits on the
 * left of the same row as the action; without, on a row of its own (New group,
 * whose action is a wide pill at the foot of the screen).
 *
 * `searchRef` is the search field of the same `PeopleSelect`: a pill removed,
 * the field is ready for the next name.
 *
 * Used by: AddMembersDialog, CreateGroupPeople, RoomPermissions.
 */
export function PickedFooter({
  idPrefix,
  picked,
  onChange,
  searchRef,
  children
}: {
  /** The prefix given to the `PeopleSelect`: `-footer`, `-picked`, `-deselect-all`. */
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
                // The button unmounts: give the focus back, as a pill does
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
