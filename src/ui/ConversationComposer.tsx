import { type ReactElement } from 'react'

import { findCommandQuery } from '@/domain/botCommand'
import { findEmojiQuery } from '@/domain/emojiShortcode'
import { mentionPattern } from '@/domain/mention'
import { type Message } from '@/domain/message'
import {
  Composer,
  type ComposerProps,
  type ComposerTrigger
} from '@/ds/Composer/Composer'
import { findMentionQuery } from '@/ds/Composer/findMentionQuery'
import { findRoomQuery } from '@/ds/Composer/findRoomQuery'
import { isInCodeBlock } from '@/ds/Composer/isInCodeBlock'

import { ComposerPicker } from './ComposerPicker'
import { useChatApp } from './chatAppContext'
import { composerFormatting } from './composerFormatting'
import { emojiSuggestions } from './emojis'
import { rememberEmoji } from './recentEmojis'
import { type useCommandSuggestions } from './useCommandSuggestions'
import { useComposerStyle } from './useComposerStyle'
import { type useConversationUploads } from './useConversationUploads'
import { useI18n } from './useI18n'
import { useMemberSuggestions } from './useMemberSuggestions'
import { type useMessageActions } from './useMessageActions'
import { useRoomSuggestions } from './useRoomSuggestions'
import { useScribe } from './useScribe'

/**
 * The composer of a conversation, in the room or in a thread: the same
 * suggestions (people, commands of the assistant, emojis), formatting,
 * Scribe, emoji picker and sources of files. The pane keeps what is its own:
 * the voice message, the poll, the meeting.
 */
export function ConversationComposer({
  roomId,
  placeholder,
  messageActions,
  uploads,
  botCommands,
  messages,
  report,
  hasScribe = false,
  canSendSilently = false,
  onTextChange,
  ...own
}: {
  roomId: string
  placeholder: string
  messageActions: ReturnType<typeof useMessageActions>
  uploads: ReturnType<typeof useConversationUploads>
  botCommands: ReturnType<typeof useCommandSuggestions>
  /** The messages of the conversation: ↑ corrects the last of the user. */
  messages: readonly Message[]
  /** Where the Scribe says it failed. */
  report: (problem: string | null) => void
  /** The room offers the Scribe (D215): a draft goes to the AI. */
  hasScribe?: boolean
  /**
   * « Send without sound » in the menu of Send (#1185): the room's text
   * composer only; never a thread reply, a file, a correction (D714).
   */
  canSendSilently?: boolean
  /** On top of the draft: the pane tells « is typing ». */
  onTextChange?: (text: string) => void
} & Pick<
  ComposerProps,
  'focusKey' | 'autoFocus' | 'voice' | 'poll' | 'meeting'
>): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const composerStyle = useComposerStyle()
  const suggestMembers = useMemberSuggestions(roomId)
  const suggestRooms = useRoomSuggestions()
  const scribe = useScribe(roomId, report)
  const { composer } = messageActions
  // Asked in order: a command only at the start, an emoji outside code
  const triggers: ComposerTrigger[] = [
    ...(botCommands.commands.length > 0
      ? [
          {
            kind: 'command' as const,
            find: findCommandQuery,
            suggest: botCommands.suggest,
            label: t('chat.commandSuggestions')
          }
        ]
      : []),
    {
      kind: 'emoji',
      find: (text, caret) =>
        isInCodeBlock(text, caret) ? null : findEmojiQuery(text, caret),
      suggest: emojiSuggestions,
      label: t('chat.emojiSuggestions'),
      onPicked: suggestion => {
        if (suggestion.insert) rememberEmoji(suggestion.insert)
      }
    },
    {
      kind: 'mention',
      find: findMentionQuery,
      suggest: suggestMembers,
      label: t('chat.mentionSuggestions')
    },
    {
      kind: 'room',
      find: (text, caret) =>
        isInCodeBlock(text, caret) ? null : findRoomQuery(text, caret),
      suggest: suggestRooms,
      label: t('chat.roomSuggestions'),
      onPicked: (_suggestion, input) => {
        app.tracking.trackUiAction({
          name: 'room_mention_inserted',
          roomId,
          input
        })
      }
    }
  ]
  return (
    <Composer
      {...own}
      layout={composerStyle}
      key={composer.key}
      focusRef={uploads.composerFocus}
      placeholder={placeholder}
      attachLabel={t('chat.attach')}
      computerLabel={t('chat.attachComputer')}
      sendLabel={t('common.send')}
      sendSilentLabel={
        canSendSilently &&
        !uploads.attachments.composerAttachments &&
        !composer.isEditing
          ? t('chat.sendSilently')
          : undefined
      }
      expandLabel={t('chat.expandComposer')}
      onExpandChange={expanded => {
        app.tracking.trackUiAction({
          name: 'composer_expanded',
          roomId,
          expanded,
          input: 'pointer'
        })
      }}
      context={composer.context}
      initialText={composer.initialText}
      initialPicked={composer.initialPicked}
      onPickedChange={composer.onPickedChange}
      attachments={uploads.attachments.composerAttachments}
      // Files waiting: the text goes with them as their caption
      onSend={
        uploads.attachments.composerAttachments
          ? uploads.attachments.confirm
          : composer.onSend
      }
      triggers={triggers}
      mentionPattern={mentionPattern}
      formatting={composerFormatting(t, app, roomId)}
      scribe={hasScribe ? scribe : undefined}
      emoji={{
        buttonLabel: t('emoji.insert'),
        picker: (onPick, close) => (
          <ComposerPicker gif={uploads.gif.tab} onPick={onPick} close={close} />
        )
      }}
      onTextChange={text => {
        composer.onTextChange(text)
        onTextChange?.(text)
      }}
      onEditLast={() => composer.editLatest(messages)}
      onAttach={file => {
        uploads.attach([file])
      }}
      drive={uploads.drive.button}
    />
  )
}
