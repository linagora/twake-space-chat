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
import { useDocs } from './useDocs'
import { useDriveSaves } from './useDriveSaves'
import { useI18n, type Translate } from './useI18n'
import { assistantRoomKey, useIsMyAssistant, useMyBot } from './useMyBot'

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

export interface MessageActions {
  onReply?: () => void
  onEdit?: () => void
  onDelete?: () => void
  onCopy?: () => void
  onCopyLink: () => void
  webLinks?: readonly string[]
  onCopyWebLink?: (url: string) => void
  onSaveToDrive?: () => void
  onSeeInDrive?: () => void
  onDownload?: () => void
  onReact?: (key: string) => void
  onRetry: () => void
  onDiscard: () => void
  onSelect?: () => void
  onForward?: () => void
  onForwardMany?: (messages: readonly Message[]) => void
  onAskAssistant?: (task?: AssistantTask) => void
  onCreateTask?: (event: MouseEvent) => void
  onCreateDocument?: (event: MouseEvent, selection: string) => void
  onOpenDocsLink?: (href: string) => boolean
  onReport?: () => void
  onShowVersions?: () => void
  translate?: (prompt: ScribePrompt) => Promise<string | null>
  autoTranslate?: AutoTranslateJob
  isPinned: boolean
  pin?: { isPinned: boolean; onToggle: () => void }
  save: { isSaved: boolean; onToggle: () => void }
  onAssociateMeeting?: () => void
}

function scribeUseOf(room: Room | undefined): 'none' | 'manual' | 'auto' {
  if (room === undefined || !offersScribe(room)) return 'none'
  return room.isEncrypted === true ? 'manual' : 'auto'
}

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
    isEditing: boolean
    onTextChange: (text: string) => void
    clearDraft: () => void
    reply: { id: string | null; clear: () => void }
    editLatest: (messages: readonly Message[]) => boolean
  }
  selection: {
    ids: ReadonlySet<string> | null
    toggle: (id: string, isRange: boolean, ordered: readonly string[]) => void
    stop: () => void
  }
  dialog: ReactElement
  askTask: ((text: string) => void) | null
  onNewTask: ((event: MouseEvent) => void) | undefined
} {
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const [replyTo, setReplyTo] = useState<Message | null>(null)
  const [draftEpoch, setDraftEpoch] = useState(0)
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
  const askAssistant =
    hasAssistant && !isAssistantRoom && !isEmbedded()
      ? app.assistant.askAssistant
      : null
  const {
    actionFor: createTaskFor,
    onNew: onNewTask,
    dialog: taskDialog
  } = useCreateTask(roomId, tellTask)
  const {
    actionFor: createDocumentFor,
    openLink: openDocsLink,
    dialog: docsDialog
  } = useDocs(roomId)
  const { data: saved } = useQuery(savedQuery(app, accountKey))
  const { data: scribeUse = 'none' } = useQuery({
    ...roomListQuery(app, accountKey),
    select: rooms =>
      scribeUseOf(rooms.find(entry => entry.room.id === roomId)?.room)
  })
  const scribe = scribeUse === 'none' ? undefined : app.scribe
  const { data: autoTranslatePref = null } = useQuery({
    ...autoTranslateQuery(app, accountKey),
    enabled: app.scribe !== null
  })
  const autoPrompt = scribeUse === 'auto' && scribe ? autoTranslatePref : null
  const savedKey = (saved ?? [])
    .filter(entry => entry.roomId === roomId)
    .map(entry => entry.eventId)
    .join(' ')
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
        onCreateDocument: createDocumentFor(message),
        onOpenDocsLink: openDocsLink,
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
    createDocumentFor,
    createTaskFor,
    driveFileIdOf,
    openInDrive,
    driveFiles,
    openDocsLink,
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
      app.messages.notifyTyping(roomId, false)
      const result = await app.encryption.discardRoomSession(roomId, 'keyboard')
      if (result.ok) notifyMessage(t('chat.sessionDiscarded'))
      else reportFailure(result)
    } else {
      const outcome = await send(text, answered?.id ?? null, mentions, isSilent)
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
      key: editing ? `edit:${editing.id}` : `new:${String(draftEpoch)}`,
      context,
      initialText: editing ? editing.text : readDraft(draft),
      initialPicked: editing ? [] : readDraftPicked(draft),
      onPickedChange: picked => {
        if (!editing) saveDraftPicked(draft, picked)
      },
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
      onTextChange: text => {
        if (!editing) saveDraft(draft, text)
      },
      editLatest: messages => {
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
        {docsDialog}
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

function canAssociate(
  message: Message,
  associated: readonly RoomMeeting[] | null
): boolean {
  const uid = message.calendarEvent?.uid
  if (uid === undefined || associated === null) return false
  return !hasMeetingUid(associated, uid)
}
