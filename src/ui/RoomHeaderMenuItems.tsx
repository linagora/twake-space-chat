import { isValidElement, type ReactElement } from 'react'

import {
  Account,
  Ai,
  Forbidden,
  Icon,
  Magnifier,
  PersonAdd,
  Sound
} from '@linagora/twake-icons'

import { type NotificationLevel } from '@/domain/notifications'
import { type Result } from '@/domain/result'
import { AssistantIcon } from '@/ds/AssistantIcon/AssistantIcon'
import { MenuAction } from '@/ds/MenuAction/MenuAction'
import { VolumeOff } from '@/ds/icons'

import { type Translate } from './useI18n'

type IconName = Parameters<typeof Icon>[0]['icon']
export type MakeItem = (
  testId: string,
  icon: IconName | ReactElement,
  label: string,
  onClick: (() => void) | null,
  isDestructive?: boolean
) => ReactElement
/** An item ChatPane hands over from the header on a phone (D473, D586). */
type Handed = { label: string; onClick: (() => void) | null } | null

/**
 * Builds the lines of the « … »: each closes the menu, then runs its action;
 * a line without one is disabled. Used by RoomHeaderMenu.
 */
export function makeItem(close: () => void): MakeItem {
  return (testId, icon, label, onClick, isDestructive = false) => (
    <MenuAction
      key={testId}
      data-testid={testId}
      icon={isValidElement(icon) ? icon : <Icon icon={icon} />}
      label={label}
      isDestructive={isDestructive}
      disabled={!onClick}
      onClick={() => {
        close()
        onClick?.()
      }}
    />
  )
}

/** A handed item, absent when ChatPane hands none. */
function handed(
  item: MakeItem,
  testId: string,
  icon: IconName | ReactElement,
  action: Handed | undefined
): ReactElement | null {
  return action ? item(testId, icon, action.label, action.onClick) : null
}

/** On a phone, Search and the assistant, taken from the header (D473). */
export function phoneItems(
  item: MakeItem,
  t: Translate,
  onSearch: (() => void) | undefined,
  assistant: Handed | undefined,
  assistantPanel: Handed | undefined
): (ReactElement | null)[] {
  return [
    onSearch
      ? item('menu-search', Magnifier, t('info.search'), () => {
          // The closing menu gives the focus back to « … »: the field takes
          // it once that is done
          requestAnimationFrame(onSearch)
        })
      : null,
    handed(item, 'menu-invite-assistant', <AssistantIcon />, assistant),
    handed(item, 'menu-assistant-panel', Ai, assistantPanel)
  ]
}

/**
 * In a direct message, the person's info, labelled as its panel
 * (`infoLabel`, issue #1479), then « Add to contacts » (D586).
 */
export function contactItems(
  item: MakeItem,
  infoLabel: string,
  peerId: string | null,
  onOpenProfile: (userId: string) => void,
  addContact: Handed | undefined
): (ReactElement | null)[] {
  return [
    peerId
      ? item('menu-view-contact', Account, infoLabel, () => {
          onOpenProfile(peerId)
        })
      : null,
    handed(item, 'menu-add-contact', PersonAdd, addContact)
  ]
}

/** Block user, for the other person of a direct message only. */
export function blockItem(
  item: MakeItem,
  t: Translate,
  peerId: string | null,
  ownUserId: string,
  onBlock: () => void
): ReactElement | null {
  return peerId && peerId !== ownUserId
    ? item('menu-block', Forbidden, t('header.blockUser'), onBlock)
    : null
}

/** Mute / Unmute, as the row menu does it (D247): muted is level `none`. */
export function muteItem(
  item: MakeItem,
  t: Translate,
  isMuted: boolean,
  choose: (level: NotificationLevel) => void
): ReactElement {
  return item(
    'menu-toggle-mute',
    isMuted ? Sound : VolumeOff,
    t(isMuted ? 'rooms.unmute' : 'rooms.bulkMute'),
    () => {
      choose(isMuted ? 'all' : 'none')
    }
  )
}

/** After a use case: `onOk` when it worked, else `fail` with its error. */
export function settle<E extends string>(
  result: Result<E>,
  onOk: () => void,
  fail: (error: E) => void
): Result<E> {
  if (result.ok) onOk()
  else fail(result.error)
  return result
}
