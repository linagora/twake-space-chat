// The person part of a side panel, one for every place a person is shown:
// the profile of an author (ProfilePanel) and the Contact info of a direct
// message (InfoPanel) (Clément, 2026-11-09). What differs by place (heading
// levels, Edit, the « … » menu, Leave) stays with each panel.
import { type ReactElement, type ReactNode } from 'react'

import { Email, Icon, Magnifier } from '@linagora/twake-icons'
import { ListItemIcon, ListItemText, MenuItem } from '@linagora/twake-mui'

import { type Contact } from '@/domain/contact'
import { type PanelSection } from '@/ds/PanelCard/PanelCard'
import { PanelTile, PanelTiles } from '@/ds/PanelTile/PanelTile'
import { Stack } from '@/ds/Stack/Stack'
import { ChatBubble, MoreVert, Videocam } from '@/ds/icons'

import { BlockAction } from './BlockAction'
import { ContactCard } from './ContactCard'
import { ShareContactAction, SharedChats } from './ContactExtras'
import { useComposeMail } from './MailCompose'
import { VerifyAction } from './VerifyAction'
import { useI18n } from './useI18n'

/** A tile that opens something and may wait for it. */
export type ContactTile = 'message' | 'video' | 'search'

/**
 * The tiles of the « Contact info » template (D188): Message / Video /
 * Search / More, each shown only when its place gives it an action.
 *
 * How it works: a missing `onMessage`, `onVideo` or `onMore` leaves its tile
 * out; the tile named by `pendingTile` is disabled while what it opens loads. The test
 * ids are `profile-*` for a person and `info-*` for a group room, whose info
 * keeps the same template.
 *
 * Used by: ProfilePanel (no More), InfoPanel.
 */
export function ContactTiles({
  idPrefix,
  pendingTile,
  onMessage,
  onVideo,
  onSearch,
  onMore
}: {
  idPrefix: 'profile' | 'info'
  pendingTile?: ContactTile
  onMessage?: () => void
  onVideo?: () => void
  onSearch: () => void
  /** Opens the « … » menu of the place under the tile. */
  onMore?: (anchor: HTMLElement) => void
}): ReactElement {
  const { t } = useI18n()
  return (
    <PanelTiles>
      {onMessage ? (
        <PanelTile
          data-testid={`${idPrefix}-message`}
          icon={<Icon icon={ChatBubble} />}
          label={t('info.message')}
          disabled={pendingTile === 'message'}
          onClick={onMessage}
        />
      ) : null}
      {onVideo ? (
        <PanelTile
          data-testid={`${idPrefix}-video`}
          icon={<Icon icon={Videocam} />}
          label={t('info.video')}
          disabled={pendingTile === 'video'}
          onClick={onVideo}
        />
      ) : null}
      <PanelTile
        data-testid={`${idPrefix}-search`}
        icon={<Icon icon={Magnifier} />}
        label={t('info.search')}
        disabled={pendingTile === 'search'}
        onClick={onSearch}
      />
      {onMore ? (
        <PanelTile
          data-testid={`${idPrefix}-more`}
          icon={<Icon icon={MoreVert} />}
          label={t('info.moreTile')}
          hasMenu
          onClick={onMore}
        />
      ) : null}
    </PanelTiles>
  )
}

/**
 * The card of a person: Matrix id, phone and e-mail with their copy
 * (ContactCard), then « Share contact » and « Block user », and the chats in
 * common under it. One's own card has the ids alone.
 *
 * How it works: `contactAction` is the row of the place just above Share
 * (« Add to contacts » of a profile), `children` those between Share and
 * Block (« Remove » of a member); `isVerifiable` puts « Verify » first. A
 * failed block or verification goes to `onFailed`: each place shows it where
 * it shows its other errors. Blocking never leaves the room (D225).
 *
 * Used by: ProfilePanel, InfoPanel (direct message).
 */
export function PersonContact({
  userId,
  name,
  person,
  extraSections,
  paddingY,
  isSelf = false,
  isVerifiable = false,
  blockTestId,
  onFailed,
  contactAction,
  children
}: {
  userId: string
  name: string
  /** Already read by the panel, again at each opening (#449). */
  person: Contact | null
  extraSections?: PanelSection[]
  /** Space above and below the card, where the panel gives none. */
  paddingY?: number
  isSelf?: boolean
  isVerifiable?: boolean
  /** `profile-ignore` in a profile, `block-user` in a direct message. */
  blockTestId: string
  onFailed: (message: string) => void
  contactAction?: ReactNode
  children?: ReactNode
}): ReactElement {
  return (
    <>
      <Stack paddingY={paddingY}>
        <ContactCard
          userId={userId}
          person={person}
          extraSections={extraSections}
        >
          {isSelf ? null : (
            <>
              {isVerifiable ? (
                <VerifyAction userId={userId} onFailed={onFailed} />
              ) : null}
              {contactAction}
              <ShareContactAction userId={userId} name={name} />
              {children}
              <BlockAction
                data-testid={blockTestId}
                userId={userId}
                name={name}
                onFailed={onFailed}
              />
            </>
          )}
        </ContactCard>
      </Stack>
      {isSelf ? null : <SharedChats userId={userId} />}
    </>
  )
}

/**
 * « Send an e-mail » to the address ToM knows of a person, a row of a « … »
 * menu (D65). `onDone` closes the menu before the composer opens.
 *
 * Used by: InfoPanel (direct message).
 */
export function EmailMenuItem({
  email,
  onDone
}: {
  email: string
  onDone: () => void
}): ReactElement {
  const { t } = useI18n()
  const composeMail = useComposeMail()
  return (
    <MenuItem
      data-testid="profile-email"
      onClick={() => {
        onDone()
        composeMail(email)
      }}
    >
      <ListItemIcon>
        <Icon icon={Email} />
      </ListItemIcon>
      <ListItemText primary={t('profile.sendEmail')} />
    </MenuItem>
  )
}
