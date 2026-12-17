import { type ReactElement } from 'react'

import { findCommandQuery } from '@/domain/botCommand'
import { findEmojiQuery } from '@/domain/emojiShortcode'
import { markdownToHtml } from '@/domain/markdown'
import { mentionPattern } from '@/domain/mention'
import { type Message } from '@/domain/message'
import {
  Composer,
  type ComposerProps,
  type ComposerTrigger
} from '@/ds/Composer/Composer'
import { isEmoticon } from '@/ds/Composer/emoticons'
import { findMentionQuery } from '@/ds/Composer/findMentionQuery'
import { findRoomQuery } from '@/ds/Composer/findRoomQuery'
import { isInCodeBlock } from '@/ds/Composer/isInCodeBlock'

import { ComposerPicker } from './ComposerPicker'
import { useChatApp } from './chatAppContext'
import { composerFormatting } from './composerFormatting'
import { useDisplayPreferences } from './displayPreferences'
import { emojiSuggestions } from './emojis'
import { rememberEmoji } from './recentEmojis'
import { type useCommandSuggestions } from './useCommandSuggestions'
import { useComposerStyle } from './useComposerStyle'
import { type useConversationUploads } from './useConversationUploads'
import { useI18n } from './useI18n'
import { useMemberSuggestions } from './useMemberSuggestions'
import { type useMessageActions } from './useMessageActions'
import { useRoomSuggestions } from './useRoomSuggestions'
import { useScheduleMessage } from './useScheduleMessage'
import { useScribe } from './useScribe'

/**
 * What the composer offers for files: nothing while a message is corrected.
 * A product choice (D737): an edit changes the text, and a file goes out as
 * its own message (the text of an edit never becomes the caption of files
 * picked before). Otherwise files waiting take the text as their caption.
 */
function fileProps(
  uploads: ReturnType<typeof useConversationUploads>,
  composer: ReturnType<typeof useMessageActions>['composer']
): Pick<ComposerProps, 'attachments' | 'onSend' | 'onAttach'> & {
  drive?: Plain<ComposerProps['drive']>
} {
  if (composer.isEditing) return { onSend: composer.onSend }
  const { composerAttachments, confirm } = uploads.attachments
  return {
    attachments: composerAttachments,
    onSend: composerAttachments ? confirm : composer.onSend,
    onAttach: file => {
      uploads.attach([file])
    },
    drive: uploads.drive.button
  }
}

/** A source as the screens make it: the words of its row are added here. */
type Plain<T> = T extends object ? Omit<T, 'description'> : T

/** A source with the title and the subtitle its row has in the « + » menu. */
function listed<S extends { label: string }>(
  source: S | undefined,
  title: string,
  description: string
): (S & { description: string }) | undefined {
  return source && { ...source, label: title, description }
}

/** A trigger that offers nothing inside a code block. */
const outsideCode =
  (find: ComposerTrigger['find']): ComposerTrigger['find'] =>
  (text, caret) =>
    isInCodeBlock(text, caret) ? null : find(text, caret)

// « :P » is an emoticon, not the start of a shortcode: no list for it
const findEmojiOutsideEmoticons: ComposerTrigger['find'] = (text, caret) => {
  const found = findEmojiQuery(text, caret)
  return found && isEmoticon(`:${found.query}`) ? null : found
}

/**
 * The words that offer suggestions in the composer of a conversation:
 * commands of the bots after « / », emojis after « : », people after « @ »,
 * rooms after « # ».
 *
 * Used by: ConversationComposer.
 */
function useComposerTriggers(
  roomId: string,
  botCommands: ReturnType<typeof useCommandSuggestions>
): ComposerTrigger[] {
  const { t } = useI18n()
  const { app } = useChatApp()
  const suggestMembers = useMemberSuggestions(roomId)
  const suggestRooms = useRoomSuggestions()
  // Asked in order: a command only at the start, an emoji outside code
  return [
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
      find: outsideCode(findEmojiOutsideEmoticons),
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
      find: outsideCode(findRoomQuery),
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
}

/** Text alone: no file waiting, no correction under way. */
function isTextAlone(
  uploads: ReturnType<typeof useConversationUploads>,
  composer: ReturnType<typeof useMessageActions>['composer']
): boolean {
  return !uploads.attachments.composerAttachments && !composer.isEditing
}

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
  canSchedule,
  isEncrypted,
  onOpenScheduled,
  onTextChange,
  poll,
  meeting,
  task,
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
  /**
   * « Schedule message » under it, and the button of the scheduled messages
   * (#1185): the room's composer only, where the server schedules messages.
   */
  canSchedule?: boolean
  /** An encrypted room: « Schedule message » is shown disabled. */
  isEncrypted?: boolean
  /** Opens the scheduled messages of the room. */
  onOpenScheduled?: () => void
  /** On top of the draft: the pane tells « is typing ». */
  onTextChange?: (text: string) => void
} & Pick<
  ComposerProps,
  | 'focusKey'
  | 'autoFocus'
  | 'voice'
  | 'associateMeeting'
  | 'taskWithAssistant'
  | 'plain'
> & {
    poll?: Plain<ComposerProps['poll']>
    meeting?: Plain<ComposerProps['meeting']>
    task?: Plain<ComposerProps['task']>
  }): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const composerStyle = useComposerStyle()
  const { markdownPreview } = useDisplayPreferences()
  const scribe = useScribe(roomId, report)
  const { composer } = messageActions
  const triggers = useComposerTriggers(roomId, botCommands)
  const files = fileProps(uploads, composer)
  // « Send without sound » and « Schedule message »: plain text only (D714)
  const isPlainText = isTextAlone(uploads, composer)
  const scheduling = useScheduleMessage({
    roomId,
    isRoomComposer: canSchedule === true,
    isPlainText,
    isEncrypted: isEncrypted === true,
    commands: botCommands.commands,
    composer,
    onTextChange,
    onOpenScheduled
  })
  return (
    <>
      <Composer
        {...own}
        layout={composerStyle}
        key={scheduling.start.key}
        focusRef={uploads.composerFocus}
        placeholder={placeholder}
        attachLabel={t('chat.attach')}
        computerLabel={t('plusMenu.deviceTitle')}
        computerDescription={t('plusMenu.deviceDescription')}
        attachMenu={{
          closeLabel: t('plusMenu.close'),
          searchPlaceholder: t('plusMenu.search'),
          noResultsLabel: query => t('plusMenu.noResults', { query })
        }}
        actionsLabel={t('chat.slashActions')}
        sendLabel={t('common.send')}
        sendSilentLabel={
          canSendSilently && isPlainText ? t('chat.sendSilently') : undefined
        }
        schedule={scheduling.schedule}
        scheduled={scheduling.scheduled}
        context={composer.context}
        initialText={scheduling.start.initialText}
        initialPicked={scheduling.start.initialPicked}
        onPickedChange={composer.onPickedChange}
        attachments={files.attachments}
        onSend={files.onSend}
        triggers={triggers}
        mentionPattern={mentionPattern}
        formatting={composerFormatting(t, app, roomId)}
        // The eye shows only once « Markdown preview » is on (Settings ›
        // Appearance); without toHtml the composer draws none
        toHtml={markdownPreview ? markdownToHtml : undefined}
        previewLabel={t('format.preview')}
        scribe={hasScribe ? scribe : undefined}
        emoji={{
          buttonLabel: t('emoji.insert'),
          picker: (onPick, close) => (
            <ComposerPicker
              gif={uploads.gif.tab}
              onPick={onPick}
              close={close}
            />
          )
        }}
        onTextChange={text => {
          composer.onTextChange(text)
          onTextChange?.(text)
        }}
        onEditLast={() => composer.editLatest(messages)}
        onAttach={files.onAttach}
        drive={listed(
          files.drive,
          t('plusMenu.driveTitle'),
          t('plusMenu.driveDescription')
        )}
        poll={listed(
          poll,
          t('plusMenu.pollTitle'),
          t('plusMenu.pollDescription')
        )}
        meeting={listed(
          meeting,
          t('plusMenu.eventTitle'),
          t('plusMenu.eventDescription')
        )}
        task={listed(
          task,
          t('plusMenu.taskTitle'),
          t('plusMenu.taskDescription')
        )}
      />
      {scheduling.dialog}
    </>
  )
}
