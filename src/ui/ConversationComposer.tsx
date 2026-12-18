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

type Plain<T> = T extends object ? Omit<T, 'description'> : T

function listed<S extends { label: string }>(
  source: S | undefined,
  title: string,
  description: string
): (S & { description: string }) | undefined {
  return source && { ...source, label: title, description }
}

const outsideCode =
  (find: ComposerTrigger['find']): ComposerTrigger['find'] =>
  (text, caret) =>
    isInCodeBlock(text, caret) ? null : find(text, caret)

const findEmojiOutsideEmoticons: ComposerTrigger['find'] = (text, caret) => {
  const found = findEmojiQuery(text, caret)
  return found && isEmoticon(`:${found.query}`) ? null : found
}

function useComposerTriggers(
  roomId: string,
  botCommands: ReturnType<typeof useCommandSuggestions>
): ComposerTrigger[] {
  const { t } = useI18n()
  const { app } = useChatApp()
  const suggestMembers = useMemberSuggestions(roomId)
  const suggestRooms = useRoomSuggestions()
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

function isTextAlone(
  uploads: ReturnType<typeof useConversationUploads>,
  composer: ReturnType<typeof useMessageActions>['composer']
): boolean {
  return !uploads.attachments.composerAttachments && !composer.isEditing
}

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
  messages: readonly Message[]
  report: (problem: string | null) => void
  hasScribe?: boolean
  canSendSilently?: boolean
  canSchedule?: boolean
  isEncrypted?: boolean
  onOpenScheduled?: () => void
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
