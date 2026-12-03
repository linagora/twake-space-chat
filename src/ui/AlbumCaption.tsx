import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { EVERYONE_MENTION } from '@/domain/mention'
import { type Message } from '@/domain/message'
import { RichText } from '@/ds/RichText/RichText'

import { notifyMessageFailed } from './MessageDialogs'
import { TranslatedText } from './MessageTranslation'
import { type MessageTranslationState } from './autoTranslate'
import { useChatApp } from './chatAppContext'
import { contactNamesQuery } from './queries'
import { useI18n } from './useI18n'
import { useParseLink } from './useParseLink'

/**
 * The caption of an album, the text of its last image (D89), or its
 * translation by the Scribe in its place.
 *
 * How it works: it only draws. The translation is held by ImageAlbum, since
 * the menu of every tile asks for it too.
 *
 * Used by: ImageAlbum, as the `content` of its MessageBubble.
 *
 * @param last The last image of the album.
 */
export function AlbumCaption({
  last,
  translation,
  onOpenProfile
}: {
  last: Message
  translation: MessageTranslationState | null
  onOpenProfile?: (userId: string, source: 'mention') => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey, userId: ownUserId } = useChatApp()
  const parseLink = useParseLink()
  const { data: contactNames } = useQuery(contactNamesQuery(app, accountKey))
  return (
    <TranslatedText translation={translation}>
      <RichText
        html={last.html}
        text={last.text}
        everyone={last.mentionsRoom === true}
        parseLink={parseLink}
        personName={userId => contactNames?.get(userId)}
        ownUserId={ownUserId}
        onEveryoneClick={
          onOpenProfile
            ? () => {
                onOpenProfile(EVERYONE_MENTION.userId, 'mention')
              }
            : undefined
        }
        expandCode={{
          buttonLabel: t('chat.expandCode'),
          title: t('chat.codeBlock'),
          closeLabel: t('common.close'),
          copyLabel: t('chat.copyCode'),
          copiedLabel: t('chat.codeCopied'),
          onCopyRefused: () => {
            notifyMessageFailed(t('chat.copyRefused'))
          }
        }}
        expandTable={{
          buttonLabel: t('chat.expandTable'),
          title: t('chat.tableTitle'),
          closeLabel: t('common.close')
        }}
        onUserLinkClick={
          onOpenProfile
            ? userId => {
                onOpenProfile(userId, 'mention')
              }
            : undefined
        }
      />
    </TranslatedText>
  )
}
