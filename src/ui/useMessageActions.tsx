import { useCallback, useMemo, useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Snackbar
} from '@linagora/twake-mui'

import { type Mention } from '@/domain/mention'
import { type Message } from '@/domain/message'
import { type Result } from '@/domain/result'
import {
  type ComposerContext,
  type ComposerSuggestion
} from '@/ds/Composer/Composer'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/** What a message lets the user do; an absent handler hides its button. */
export interface MessageActions {
  onReply?: () => void
  onEdit?: () => void
  onDelete?: () => void
  onCopyLink: () => void
  onReact: (key: string) => void
  /** A message of the user that failed to go out. */
  onRetry: () => void
  onDiscard: () => void
}

/**
 * Reply, edit, delete and react, for one list of messages (a room or a
 * thread) and its composer. `send` posts a new message, `replyToId` set when
 * it answers one; null when the list has no replies (a thread).
 */
export function useMessageActions(
  roomId: string,
  report: (problem: string) => void,
  send: (
    text: string,
    replyToId: string | null,
    mentions: readonly Mention[]
  ) => Promise<void>,
  canReply: boolean
): {
  actionsFor: (message: Message) => MessageActions
  composer: {
    key: string
    context: ComposerContext | null
    initialText: string
    onSend: (text: string, picked: readonly ComposerSuggestion[]) => void
  }
  dialog: ReactElement
} {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [replyTo, setReplyTo] = useState<Message | null>(null)
  const [editing, setEditing] = useState<Message | null>(null)
  const [deleting, setDeleting] = useState<Message | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const reportFailure = useCallback(
    (result: Result<string>): void => {
      if (!result.ok) report(t('chat.actionFailed', { reason: result.error }))
    },
    [report, t]
  )
  const cancel = (): void => {
    setReplyTo(null)
    setEditing(null)
  }

  const copyLink = useCallback(
    async (messageId: string): Promise<void> => {
      const result = await app.copyMessageLink(roomId, messageId, 'pointer')
      // Refused clipboard (no https, no permission): the link to copy by hand
      setNotice(
        result.ok
          ? t('chat.linkCopied')
          : t('chat.linkToCopy', { link: result.link })
      )
    },
    [app, roomId, t]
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
        // Only a text of the user can be corrected
        onEdit:
          message.isOwn && !message.attachment && !message.undecryptable
            ? () => {
                setReplyTo(null)
                setEditing(message)
              }
            : undefined,
        onDelete: message.isOwn
          ? () => {
              setDeleting(message)
            }
          : undefined,
        onRetry: () => {
          void app
            .retryMessage(roomId, message.id, 'pointer')
            .then(reportFailure)
        },
        onDiscard: () => {
          void app
            .discardMessage(roomId, message.id, 'pointer')
            .then(reportFailure)
        },
        onReact: key => {
          void app
            .toggleReaction(
              roomId,
              message.id,
              key,
              message.reactions,
              'pointer'
            )
            .then(reportFailure)
        },
        onCopyLink: () => {
          void copyLink(message.id)
        }
      }
      cache.set(message, actions)
      return actions
    }
  }, [app, canReply, copyLink, reportFailure, roomId])

  const context: ComposerContext | null = editing
    ? {
        title: t('chat.editing'),
        text: editing.text,
        cancelLabel: t('common.cancel'),
        onCancel: cancel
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
    mentions: readonly Mention[]
  ): Promise<void> => {
    const target = editing
    const answered = replyTo
    cancel()
    if (target) {
      reportFailure(await app.editMessage(roomId, target.id, text, 'keyboard'))
    } else {
      await send(text, answered?.id ?? null, mentions)
    }
  }

  const confirmDelete = async (): Promise<void> => {
    const target = deleting
    setDeleting(null)
    if (target) {
      reportFailure(await app.deleteMessage(roomId, target.id, 'pointer'))
    }
  }

  return {
    actionsFor,
    composer: {
      // A new key starts the composer from the text being corrected
      key: editing ? `edit:${editing.id}` : 'new',
      context,
      initialText: editing?.text ?? '',
      // A suggestion of the composer is a member: its id is the user id
      onSend: (text, picked) => {
        void submit(
          text,
          picked.map(suggestion => ({
            userId: suggestion.id,
            name: suggestion.label
          }))
        )
      }
    },
    dialog: (
      <>
        <Snackbar
          open={notice !== null}
          message={notice}
          autoHideDuration={4000}
          data-testid="message-notice"
          onClose={() => {
            setNotice(null)
          }}
        />
        <Dialog
          open={deleting !== null}
          size="small"
          aria-labelledby="delete-title"
          onClose={() => {
            setDeleting(null)
          }}
        >
          <DialogTitle id="delete-title">{t('chat.deleteTitle')}</DialogTitle>
          <DialogContent>
            <DialogContentText>{t('chat.deleteText')}</DialogContentText>
          </DialogContent>
          <DialogActions>
            <Button
              onClick={() => {
                setDeleting(null)
              }}
            >
              {t('common.cancel')}
            </Button>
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
