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

export type ContactTile = 'message' | 'video' | 'search'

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
  person: Contact | null
  extraSections?: PanelSection[]
  paddingY?: number
  isSelf?: boolean
  isVerifiable?: boolean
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
