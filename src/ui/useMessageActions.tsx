import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement
} from 'react'
import { useNavigate, type NavigateFunction } from 'react-router'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText
} from '@linagora/twake-mui'

import { isEmbedded } from '@/app/embedSignIn'
import { type AskedMessage } from '@/application/useCases/assistant'
import { type Attachment } from '@/domain/attachment'
import { type AssistantTask } from '@/domain/bot'
import { findLocalCommand } from '@/domain/botCommand'
import { autoTranslationOf } from '@/domain/languageGuess'
import { hasMeetingUid } from '@/domain/meetingFields'
import { type Mention } from '@/domain/mention'
import {
  isEditable,
  isSelectable,
  isTranslatable,
  type Message
} from '@/domain/message'
import { type Result } from '@/domain/result'
import { offersScribe, type Room } from '@/domain/room'
import { type RoomMeeting } from '@/domain/roomMeetings'
import { type ScribePrompt } from '@/domain/scribe'
import { extractLinks } from '@/domain/sharedContent'
import {
  type ComposerContext,
  type ComposerSuggestion
} from '@/ds/Composer/Composer'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { ConfirmDialog } from './ConfirmDialog'
import {
  MessageDialogs,
  notifyMessage,
  notifyMessageFailed,
  type MessageDialog
} from './MessageDialogs'
import { type AutoTranslateJob } from './autoTranslate'
import { useChatApp } from './chatAppContext'
import { savedMessagesPath } from './createPath'
import { describeError } from './describeError'
import { downloadAttachment } from './downloadAttachment'
import {
  onRemoteDraft,
  readDraft,
  readDraftPicked,
  saveDraft,
  saveDraftPicked
} from './drafts'
import { showSavedToDrive } from './driveSavedToast'
import { neighbourOfMessage } from './focusMessage'
import { pickedMentions } from './pickedMentions'
import {
  autoTranslateQuery,
  chatKeys,
  permissionsQuery,
  pinsQuery,
  roomListQuery,
  roomMeetingsQuery,
  savedQuery
} from './queries'
import { useIsReadOnly } from './takeOver'
import { showToast } from './toasts'
import { toggleReactionAtOnce } from './toggleReactionAtOnce'
import { useCreateTask } from './useCreateTask'
import { useDriveSaves } from './useDriveSaves'
import { useI18n, type Translate } from './useI18n'
import { assistantRoomKey, useIsMyAssistant, useMyBot } from './useMyBot'

/**
 * What a bot account may not do before its owner takes the room over (D946):
 * react, correct, delete, pin and forward write (and the selection bar, which forwards, pins
 * and deletes) as the bot, so their handlers go.
 */
function withoutWrites(actions: MessageActions): MessageActions {
  return {
    ...actions,
    onReact: undefined,
    onEdit: undefined,
    onDelete: undefined,
    onForward: undefined,
    onForwardMany: undefined,
    onSelect: undefined,
    pin: undefined
  }
}

/** What a message lets the user do; an absent handler hides its button. */
export interface MessageActions {
  onReply?: () => void
  onEdit?: () => void
  onDelete?: () => void
  /** Absent for a message without text. */
  onCopy?: () => void
  onCopyLink: () => void
  /** The web addresses in the text; absent or empty: no « Copy link » item. */
  webLinks?: readonly string[]
  /** Copies one of `webLinks` (« Copy link » of the menu). */
  onCopyWebLink?: (url: string) => void
  /** Only for a message with a file, where the app has Twake Drive. */
  onSaveToDrive?: () => void
  /** Only for an attachment saved to Drive and still there: opens it in Drive. */
  onSeeInDrive?: () => void
  /** Only for a message with a file or media. */
  onDownload?: () => void
  /** Absent while the room is read only (D946): no reaction can be sent. */
  onReact?: (key: string) => void
  /** A message of the user that failed to go out. */
  onRetry: () => void
  onDiscard: () => void
  /** Starts the selection mode with this message ticked. */
  onSelect?: () => void
  /** Under « More actions ». */
  onForward?: () => void
  /** Forwards several messages through one dialog: all the images of an album. */
  onForwardMany?: (messages: readonly Message[]) => void
  /** Absent without an assistant, and in its own room (D74). */
  onAskAssistant?: (task?: AssistantTask) => void
  /** The form of Twake Tasks, prefilled with the message (`useCreateTask`). */
  onCreateTask?: (event: MouseEvent) => void
  onReport?: () => void
  /** Only for a corrected message: its earlier versions. */
  onShowVersions?: () => void
  /**
   * The text in the language of `prompt`, for the reader alone (nothing goes
   * to the room); null when the sign-in did not happen or the Scribe failed,
   * said through `report`. Absent where the Scribe cannot translate it: a
   * message of the user, without text, or a room that does not offer the
   * Scribe (D73, D215).
   */
  translate?: (prompt: ScribePrompt) => Promise<string | null>
  /**
   * Set while the user turned the automatic translation on (D617) and this
   * message qualifies: of someone else, in a room in the clear that offers
   * the Scribe, clearly in another language. Its bubble then asks once on
   * screen, through the brakes of autoTranslate.ts.
   */
  autoTranslate?: AutoTranslateJob
  /** The message is pinned in the room: its bubble shows a pin. */
  isPinned: boolean
  /** Absent when the user may not pin in this room. */
  pin?: { isPinned: boolean; onToggle: () => void }
  /** Saved for the user alone (D59). */
  save: { isSaved: boolean; onToggle: () => void }
  /**
   * A meeting card not yet associated with the room, for who may change its
   * meetings (lot 3 of Meetings in Chat): « Associate with the room ».
   */
  onAssociateMeeting?: () => void
}

/**
 * What a room lets the Scribe do with the messages of others: nothing, a
 * translation asked by hand, or also by itself, never in an encrypted room
 * (D617: no text goes to the AI without a click there).
 */
function scribeUseOf(room: Room | undefined): 'none' | 'manual' | 'auto' {
  if (room === undefined || !offersScribe(room)) return 'none'
  return room.isEncrypted === true ? 'manual' : 'auto'
}

/** The automatic translation of a message; undefined: never by itself. */
function autoJobOf(
  message: Message,
  prompt: ScribePrompt | null,
  isReady: () => boolean,
  translate: (prompt: ScribePrompt, text: string) => Promise<string | null>
): AutoTranslateJob | undefined {
  const into = autoTranslationOf(message, prompt)
  return into === undefined
    ? undefined
    : { isReady, translate: () => translate(into, message.text) }
}

/**
 * « Message saved », on the toast host, with « View » to Activity › Saved
 * (`viewPath`, savedMessagesPath); without it inside Twake Space, which has
 * no Activity. The action makes it stay until closed (D636).
 */
function notifySaved(
  t: Translate,
  viewPath: string | undefined,
  navigate: NavigateFunction
): void {
  showToast({
    message: t('chat.messageSaved'),
    testId: 'message-notice',
    action:
      viewPath === undefined
        ? undefined
        : close => (
            <Button
              size="small"
              color="inherit"
              data-testid="message-notice-view"
              onClick={() => {
                close()
                void navigate(viewPath)
              }}
            >
              {t('chat.viewSaved')}
            </Button>
          )
  })
}

/**
 * Reply, edit, delete and react, for one list of messages (a room or a
 * thread) and its composer. `send` posts a new message, `replyToId` set when
 * it answers one; `canReply` false where the user may not post. `draft`:
 * where the composer keeps what the user started to write (`draftKey`).
 * `tellTask`: sends the title and link of a task saved from the « + » or « / »
 * of the room composer (`useCreateTask`); absent in a thread (D903).
 */
export function useMessageActions(
  roomId: string,
  report: (problem: string) => void,
  send: (
    text: string,
    replyToId: string | null,
    mentions: readonly Mention[],
    isSilent?: boolean
  ) => Promise<'refused' | undefined>,
  canReply: boolean,
  draft: string,
  tellTask?: (text: string) => void
): {
  actionsFor: (message: Message) => MessageActions
  composer: {
    key: string
    context: ComposerContext | null
    initialText: string
    initialPicked: readonly ComposerSuggestion[]
    onPickedChange: (picked: readonly ComposerSuggestion[]) => void
    onSend: (
      text: string,
      picked: readonly ComposerSuggestion[],
      options?: { isSilent: true }
    ) => void
    /** A correction is under way: it carries no « without sound » mark. */
    isEditing: boolean
    onTextChange: (text: string) => void
    /** Forgets the draft and empties the field: its text went into a caption. */
    clearDraft: () => void
    /** The message being answered, whose quote a file sent now takes along. */
    reply: { id: string | null; clear: () => void }
    /** ↑ in an empty composer: corrects the last text of the user, if any. */
    editLatest: (messages: readonly Message[]) => boolean
  }
  /** Selection mode: `ids` is null when it is off. */
  selection: {
    ids: ReadonlySet<string> | null
    /** `ordered`: the ids that can be ticked, in timeline order. */
    toggle: (id: string, isRange: boolean, ordered: readonly string[]) => void
    stop: () => void
  }
  dialog: ReactElement
  /**
   * « Create a task with the assistant » from the composer (« / »): the text
   * typed, with the user as its author; null where the assistant is not
   * offered (none, its own room, Twake Space).
   */
  askTask: ((text: string) => void) | null
  /** « Create a task » from the composer: an empty form; undefined without Tasks. */
  onNewTask: ((event: MouseEvent) => void) | undefined
} {
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const [replyTo, setReplyTo] = useState<Message | null>(null)
  const [draftEpoch, setDraftEpoch] = useState(0)
  // Another tab changed the draft: the composer shows it, the last change
  // wins (D512)
  useEffect(
    () =>
      onRemoteDraft(key => {
        if (key === draft) setDraftEpoch(epoch => epoch + 1)
      }),
    [draft]
  )
  const [messageDialog, setMessageDialog] = useState<MessageDialog>(null)
  const { data: pins } = useQuery(pinsQuery(app, accountKey, roomId))
  const canPin = pins?.canChange ?? false
  const { data: meetings } = useQuery(
    roomMeetingsQuery(app, accountKey, roomId)
  )
  // Kept by TanStack Query while the meetings are the same, so the memo below
  // changes only when they do; null when the user may not associate one
  const associated = meetings?.canChange ? meetings.meetings : null
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const canRedact = permissions?.canRedact ?? false
  const isReadOnly = useIsReadOnly(roomId)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const hasAssistant = useMyBot() !== null
  const isAssistantRoom = useIsMyAssistant().isRoom(roomId)
  // Never inside Twake Space, which has its own assistant panel (D164)
  const askAssistant =
    hasAssistant && !isAssistantRoom && !isEmbedded()
      ? app.assistant.askAssistant
      : null
  const {
    actionFor: createTaskFor,
    onNew: onNewTask,
    dialog: taskDialog
  } = useCreateTask(roomId, tellTask)
  const { data: saved } = useQuery(savedQuery(app, accountKey))
  // A string: the memo below changes only when the room changes what it
  // lets the Scribe do, not on every change of the room list
  const { data: scribeUse = 'none' } = useQuery({
    ...roomListQuery(app, accountKey),
    select: rooms =>
      scribeUseOf(rooms.find(entry => entry.room.id === roomId)?.room)
  })
  const scribe = scribeUse === 'none' ? undefined : app.scribe
  // The automatic translation (D617): its setting read once for the pane,
  // never per message; null while off, and then no message gets a job
  const { data: autoTranslatePref = null } = useQuery({
    ...autoTranslateQuery(app, accountKey),
    enabled: app.scribe !== null
  })
  const autoPrompt = scribeUse === 'auto' && scribe ? autoTranslatePref : null
  // A string: the memo below changes only when the saved messages do
  const savedKey = (saved ?? [])
    .filter(entry => entry.roomId === roomId)
    .map(entry => entry.eventId)
    .join(' ')
  // A string: the memo below changes only when the pins do
  const pinnedKey = (pins?.messages ?? []).map(pinned => pinned.id).join(' ')
  const [editing, setEditing] = useState<Message | null>(null)
  const [deleting, setDeleting] = useState<Message | null>(null)
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null)
  const [anchorId, setAnchorId] = useState<string | null>(null)

  const reportFailure = useCallback(
    (result: Result<string>): void => {
      if (!result.ok)
        report(
          t('chat.actionFailed', { reason: describeError(t, result.error) })
        )
    },
    [report, t]
  )
  // The request of a task (or an e-mail, a meeting) to the assistant, then
  // the user goes to its room. Null where the assistant is not offered.
  const askAbout = useCallback(
    (message: AskedMessage, task?: AssistantTask): void => {
      if (!askAssistant) return
      void askAssistant(roomId, message, 'pointer', task).then(result => {
        reportFailure(result)
        if (!result.ok) return undefined
        queryClient.setQueryData(assistantRoomKey(accountKey), result.roomId)
        return navigate(`/rooms/${encodeURIComponent(result.roomId)}`)
      })
    },
    [accountKey, askAssistant, navigate, queryClient, reportFailure, roomId]
  )
  const cancel = (): void => {
    setReplyTo(null)
    setEditing(null)
  }

  const copyLink = useCallback(
    async (messageId: string): Promise<void> => {
      const result = await app.messages.copyMessageLink(
        roomId,
        messageId,
        'pointer'
      )
      // Refused clipboard (no https, no permission): the link to copy by hand
      if (result.ok) notifyMessage(t('chat.linkCopied'))
      else notifyMessageFailed(t('chat.linkToCopy', { link: result.link }))
    },
    [app, roomId, t]
  )

  const copyText = useCallback(
    async (text: string): Promise<void> => {
      try {
        await navigator.clipboard.writeText(text)
        app.tracking.trackUiAction({
          name: 'message_copied',
          roomId,
          input: 'pointer'
        })
        notifyMessage(t('chat.messageCopied'))
      } catch {
        notifyMessageFailed(t('chat.copyRefused'))
      }
    },
    [app, roomId, t]
  )

  const driveFiles = app.driveFiles
  const {
    fileIdOf: driveFileIdOf,
    recordSave: recordDriveSave,
    open: openInDrive,
    organize: organizeInDrive,
    dialog: driveDialog
  } = useDriveSaves(roomId)
  // Within the click: the sign-in to the Twake SSO is silent, as the Scribe's
  // A save in flight ignores further clicks: one file, not three
  const isSaving = useRef(false)
  const saveToDrive = useCallback(
    async (messageId: string, attachment: Attachment): Promise<void> => {
      if (!driveFiles || isSaving.current) return
      isSaving.current = true
      try {
        if (!driveFiles.isSignedIn()) await driveFiles.signIn()
        const opened = await app.attachments.openAttachment(
          roomId,
          messageId,
          'pointer'
        )
        if (!opened.ok) throw new Error('attachment not opened')
        const saved = await driveFiles.saveFile({
          reference: messageId,
          name: attachment.name,
          mimeType: attachment.mimeType,
          data: new Uint8Array(opened.data).buffer
        })
        await recordDriveSave(messageId, saved.fileId)
        app.tracking.trackUiAction({
          name: 'attachment_saved_to_drive',
          roomId,
          input: 'pointer'
        })
        showSavedToDrive(saved.fileId, t, fileId => {
          app.tracking.trackUiAction({
            name: 'attachment_organized_in_drive',
            roomId,
            input: 'pointer'
          })
          organizeInDrive(fileId)
        })
      } catch {
        notifyMessageFailed(t('chat.saveToDriveFailed'))
      } finally {
        isSaving.current = false
      }
    },
    [app, driveFiles, organizeInDrive, recordDriveSave, roomId, t]
  )

  const copyWebLink = useCallback(
    async (url: string): Promise<void> => {
      try {
        await navigator.clipboard.writeText(url)
        app.tracking.trackUiAction({
          name: 'message_web_link_copied',
          roomId,
          input: 'pointer'
        })
        notifyMessage(t('chat.linkCopied'))
      } catch {
        notifyMessageFailed(t('chat.copyRefused'))
      }
    },
    [app, roomId, t]
  )

  // As the Scribe of the composer (useScribe): the sign-in to the Twake SSO
  // is silent, in a hidden frame, never a popup
  const translateText = useCallback(
    async (prompt: ScribePrompt, text: string): Promise<string | null> => {
      if (!scribe) return null
      app.tracking.trackUiAction({
        name: 'message_translated',
        roomId,
        prompt,
        input: 'pointer'
      })
      try {
        if (!scribe.isSignedIn()) await scribe.signIn()
        if (!scribe.isSignedIn()) return null
        return await scribe.rewrite(roomId, prompt, text)
      } catch {
        report(t('scribe.translateFailed'))
        return null
      }
    },
    [app, report, roomId, scribe, t]
  )

  // By itself (D617): never the SSO, never a toast. Signed in only (isReady);
  // autoTranslate.ts queues it, caps it and drops a failure in silence
  const isScribeReady = useCallback(
    () => scribe?.isSignedIn() === true,
    [scribe]
  )
  const autoTranslateText = useCallback(
    (prompt: ScribePrompt, text: string): Promise<string | null> => {
      if (!scribe) return Promise.resolve(null)
      app.tracking.trackUiAction({
        name: 'message_auto_translated',
        roomId,
        prompt
      })
      return scribe.rewrite(roomId, prompt, text)
    },
    [app, roomId, scribe]
  )

  // Saved messages live in the Activity (D59, D318), where nobody found them
  // (Bob, 2026-11-09): a save says so. Read at the click, not from the
  // router: the hook re-renders on no navigation for it
  const toggleSaved = useCallback(
    async (messageId: string, isSaved: boolean): Promise<void> => {
      const result = await app.messages.setSaved(
        roomId,
        messageId,
        isSaved,
        'pointer'
      )
      reportFailure(result)
      if (result.ok && isSaved)
        notifySaved(t, savedMessagesPath(window.location.pathname), navigate)
      await queryClient.invalidateQueries({
        queryKey: chatKeys.saved(accountKey)
      })
    },
    [accountKey, app, navigate, queryClient, reportFailure, roomId, t]
  )

  // The card stays as it is: only the room's state changes
  const associateMeeting = useCallback(
    async (messageId: string): Promise<void> => {
      const result = await app.meetings.associateMeeting(
        roomId,
        messageId,
        'pointer'
      )
      reportFailure(result)
      if (result.ok) notifyMessage(t('meeting.associatedToast'))
      await queryClient.invalidateQueries({
        queryKey: chatKeys.roomMeetings(accountKey, roomId)
      })
    },
    [accountKey, app, queryClient, reportFailure, roomId, t]
  )

  // One object per message, kept while the message is the same: the
  // memoised `MessageItem` renders again only when its message changed
  const actionsFor = useMemo(() => {
    const cache = new WeakMap<Message, MessageActions>()
    return (message: Message): MessageActions => {
      const cached = cache.get(message)
      if (cached) return cached
      const actions: MessageActions = {
        onReply: canReply
          ? () => {
              setEditing(null)
              setReplyTo(message)
            }
          : undefined,
        // Only a text, or the caption of a file, of the user can be corrected
        // A poll is corrected in its dialog, while nobody voted
        onEdit: message.poll?.canEdit
          ? () => {
              setMessageDialog({ kind: 'poll', message })
            }
          : isEditable(message)
            ? () => {
                setReplyTo(null)
                setEditing(message)
              }
            : undefined,
        onDelete:
          message.isOwn || canRedact
            ? () => {
                setDeleting(message)
              }
            : undefined,
        onRetry: () => {
          void app.messages
            .retryMessage(roomId, message.id, 'pointer')
            .then(reportFailure)
        },
        onDiscard: () => {
          void app.messages
            .discardMessage(roomId, message.id, 'pointer')
            .then(reportFailure)
        },
        onReact: key => {
          void toggleReactionAtOnce(
            queryClient,
            { accountKey, roomId, userId },
            message.id,
            key,
            () =>
              app.messages.toggleReaction(
                roomId,
                message.id,
                key,
                message.reactions,
                'pointer'
              )
          ).then(reportFailure)
        },
        onCopy:
          message.undecryptable || message.text === ''
            ? undefined
            : () => {
                void copyText(message.text)
              },
        onCopyLink: () => {
          void copyLink(message.id)
        },
        webLinks: message.undecryptable ? [] : extractLinks(message.text),
        onCopyWebLink: url => {
          void copyWebLink(url)
        },
        // « See in Drive » takes the place of « To Twake Drive »
        onSaveToDrive:
          driveFiles && message.attachment && !driveFileIdOf(message.id)
            ? () => {
                if (message.attachment)
                  void saveToDrive(message.id, message.attachment)
              }
            : undefined,
        onSeeInDrive:
          message.attachment && driveFileIdOf(message.id)
            ? () => {
                openInDrive(message.id)
              }
            : undefined,
        onDownload: message.attachment
          ? () => {
              if (message.attachment) {
                void downloadAttachment(
                  app,
                  roomId,
                  message.id,
                  message.attachment
                )
              }
            }
          : undefined,
        onSelect: isSelectable(message)
          ? () => {
              setSelected(new Set([message.id]))
              setAnchorId(message.id)
            }
          : undefined,
        // A poll forwarded would be a copy with its own votes: never (D413)
        onForward:
          message.undecryptable || message.notice || message.poll
            ? undefined
            : () => {
                setMessageDialog({ kind: 'forward', message })
              },
        onForwardMany:
          message.undecryptable || message.notice || message.poll
            ? undefined
            : (messages: readonly Message[]) => {
                setMessageDialog({ kind: 'forward', message, messages })
              },
        onAskAssistant:
          !askAssistant || message.undecryptable || message.notice
            ? undefined
            : (task?: AssistantTask) => {
                askAbout(
                  {
                    senderId: message.senderId,
                    senderName: message.senderName,
                    text:
                      message.text === ''
                        ? (message.attachment?.name ?? '')
                        : message.text
                  },
                  task
                )
              },
        onCreateTask: createTaskFor(message),
        onReport: message.isOwn
          ? undefined
          : () => {
              setMessageDialog({ kind: 'report', message })
            },
        onShowVersions: message.isEdited
          ? () => {
              setMessageDialog({ kind: 'versions', message })
            }
          : undefined,
        translate:
          scribe && isTranslatable(message)
            ? prompt => translateText(prompt, message.text)
            : undefined,
        autoTranslate: autoJobOf(
          message,
          autoPrompt,
          isScribeReady,
          autoTranslateText
        ),
        save: {
          isSaved: savedKey.split(' ').includes(message.id),
          onToggle: () => {
            void toggleSaved(
              message.id,
              !savedKey.split(' ').includes(message.id)
            )
          }
        },
        isPinned: pinnedKey.split(' ').includes(message.id),
        pin: canPin
          ? {
              isPinned: pinnedKey.split(' ').includes(message.id),
              onToggle: () => {
                void app.messages
                  .setPinned(
                    roomId,
                    [message.id],
                    !pinnedKey.split(' ').includes(message.id),
                    'pointer'
                  )
                  .then(reportFailure)
              }
            }
          : undefined,
        onAssociateMeeting: canAssociate(message, associated)
          ? () => {
              void associateMeeting(message.id)
            }
          : undefined
      }
      const shown = isReadOnly ? withoutWrites(actions) : actions
      cache.set(message, shown)
      return shown
    }
  }, [
    app,
    accountKey,
    associateMeeting,
    associated,
    autoPrompt,
    autoTranslateText,
    canReply,
    isReadOnly,
    askAssistant,
    askAbout,
    canPin,
    canRedact,
    copyLink,
    copyText,
    copyWebLink,
    createTaskFor,
    driveFileIdOf,
    openInDrive,
    driveFiles,
    isScribeReady,
    pinnedKey,
    queryClient,
    reportFailure,
    roomId,
    saveToDrive,
    savedKey,
    scribe,
    toggleSaved,
    translateText,
    userId
  ])

  const context: ComposerContext | null = editing
    ? {
        title: t('chat.editing'),
        text: editing.text || (editing.attachment?.name ?? ''),
        cancelLabel: t('common.cancel'),
        onCancel: cancel,
        allowEmpty: editing.attachment !== null
      }
    : replyTo
      ? {
          title: t('chat.replyingTo', { name: replyTo.senderName }),
          text: replyTo.attachment?.name ?? replyTo.text,
          cancelLabel: t('common.cancel'),
          onCancel: cancel
        }
      : null

  const submit = async (
    text: string,
    mentions: readonly Mention[],
    isSilent = false
  ): Promise<void> => {
    const target = editing
    const answered = replyTo
    cancel()
    if (target) {
      reportFailure(
        await app.messages.editMessage(
          roomId,
          target.id,
          text,
          'keyboard',
          target.attachment !== null,
          mentions
        )
      )
    } else if (findLocalCommand(text) === 'discardsession') {
      // Run here, never sent: the room only stops seeing the user type
      app.messages.notifyTyping(roomId, false)
      const result = await app.encryption.discardRoomSession(roomId, 'keyboard')
      if (result.ok) notifyMessage(t('chat.sessionDiscarded'))
      else reportFailure(result)
    } else {
      const outcome = await send(text, answered?.id ?? null, mentions, isSilent)
      // Refused before it left (an unknown « / »): the text comes back to be
      // corrected
      if (outcome === 'refused') {
        saveDraft(draft, text)
        setDraftEpoch(epoch => epoch + 1)
      }
    }
  }

  const confirmDelete = async (): Promise<void> => {
    const target = deleting
    setDeleting(null)
    if (target) {
      // The keyboard goes to the next message, not back to the top of the page
      const neighbour = neighbourOfMessage(target.id)
      reportFailure(
        await app.messages.deleteMessage(roomId, target.id, 'pointer', {
          own: target.isOwn
        })
      )
      neighbour?.focus()
    }
  }

  return {
    actionsFor,
    askTask: askAssistant
      ? (text: string): void => {
          askAbout({ senderId: userId, senderName: userId, text }, 'task')
        }
      : null,
    onNewTask,
    selection: {
      ids: selected,
      toggle: (id, isRange, ordered) => {
        const next = new Set(selected ?? [])
        const from = anchorId === null ? -1 : ordered.indexOf(anchorId)
        const to = ordered.indexOf(id)
        if (isRange && from >= 0 && to >= 0) {
          for (const between of ordered.slice(
            Math.min(from, to),
            Math.max(from, to) + 1
          )) {
            next.add(between)
          }
        } else if (!next.delete(id)) next.add(id)
        setSelected(next)
        setAnchorId(id)
      },
      stop: () => {
        setSelected(null)
        setAnchorId(null)
      }
    },
    composer: {
      // A new key starts the composer from the text being corrected
      key: editing ? `edit:${editing.id}` : `new:${String(draftEpoch)}`,
      context,
      initialText: editing ? editing.text : readDraft(draft),
      initialPicked: editing ? [] : readDraftPicked(draft),
      onPickedChange: picked => {
        if (!editing) saveDraftPicked(draft, picked)
      },
      // A suggestion of the composer is a member, its id the user id, or a
      // room, its id the alias or room id
      onSend: (text, picked, options) => {
        if (!editing) saveDraft(draft, '')
        void submit(text, pickedMentions(picked), options?.isSilent)
      },
      isEditing: editing !== null,
      clearDraft: () => {
        saveDraft(draft, '')
        setDraftEpoch(epoch => epoch + 1)
      },
      reply: {
        id: replyTo?.id ?? null,
        clear: () => {
          setReplyTo(null)
        }
      },
      // A correction is not a draft: the draft comes back after it
      onTextChange: text => {
        if (!editing) saveDraft(draft, text)
      },
      editLatest: messages => {
        // Still on its way counts: the edit waits for its id on the server
        const latest = messages.findLast(
          message => message.isOwn && message.sendStatus !== 'failed'
        )
        if (!latest || !isEditable(latest)) return false
        setReplyTo(null)
        setEditing(latest)
        return true
      }
    },
    dialog: (
      <>
        {taskDialog}
        {driveDialog}
        <MessageDialogs
          roomId={roomId}
          dialog={messageDialog}
          onClose={() => {
            setMessageDialog(null)
          }}
          onDone={notifyMessage}
          onFailed={notifyMessageFailed}
        />
        <ConfirmDialog
          data-testid="delete-message-confirm"
          open={deleting !== null && !deleting.isOwn}
          title={t('chat.deleteOthersTitle')}
          text={t('chat.deleteOthersText')}
          confirmLabel={t('chat.delete')}
          onClose={() => {
            setDeleting(null)
          }}
          onConfirm={() => {
            void confirmDelete()
          }}
        />
        <Dialog
          data-testid="delete-message-confirm"
          open={deleting?.isOwn === true}
          size="small"
          aria-labelledby="delete-title"
          onClose={() => {
            setDeleting(null)
          }}
        >
          <ClosableDialogTitle
            id="delete-title"
            onClose={() => {
              setDeleting(null)
            }}
          >
            {t('chat.deleteTitle')}
          </ClosableDialogTitle>
          <DialogContent>
            <DialogContentText>{t('chat.deleteText')}</DialogContentText>
          </DialogContent>
          <DialogActions>
            <Button
              variant="contained"
              color="error"
              data-testid="confirm-delete"
              onClick={() => {
                void confirmDelete()
              }}
            >
              {t('chat.delete')}
            </Button>
          </DialogActions>
        </Dialog>
      </>
    )
  }
}

/**
 * Whether « Associate with the room » is offered on a message: a meeting
 * card, for who may change the meetings (`associated` not null), whose
 * meeting (by its uid of Calendar) is not associated yet.
 */
function canAssociate(
  message: Message,
  associated: readonly RoomMeeting[] | null
): boolean {
  const uid = message.calendarEvent?.uid
  if (uid === undefined || associated === null) return false
  return !hasMeetingUid(associated, uid)
}
