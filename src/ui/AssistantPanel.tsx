import { useQuery } from '@tanstack/react-query'
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactElement
} from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import {
  Button,
  CircularProgress,
  Typography,
  useColorScheme
} from '@linagora/twake-mui'

import { mayPostIn } from '@/domain/conversationView'
import { AssistantFrame } from '@/ds/AssistantFrame/AssistantFrame'
import { IconAction } from '@/ds/IconAction/IconAction'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { appendToDraft, draftKey } from './drafts'
import { permissionsQuery, roomListQuery } from './queries'
import { showToast } from './toasts'
import { useI18n } from './useI18n'
import { type AssistantRequest } from './useInfoPanel'

type State = 'loading' | 'ready' | 'failed'

/**
 * Twake Assistant in the side pane of a room, on its messages or on one
 * thread: it summarises, lists the decisions and tasks, and hands an answer
 * back to the draft of the room (« Insert »).
 *
 * How it works: an Effect asks `app.openAssistantPanel` to draw the Cozy
 * intent in a container (an iframe). The Effect synchronises with that frame
 * outside React: its cleanup aborts it, so StrictMode's double run and a
 * closed pane remove the frame. What the assistant is given (the new messages,
 * the words, the theme) is read once, when it opens, through
 * `useEffectEvent`: new messages or a change of language never reopen it.
 * Until the frame says it is ready the pane holds our header, a loading mark,
 * or the failure with Retry; once ready the assistant draws its own header
 * and close, and ours goes.
 *
 * Used by: RoomsScreen, in the side pane (lazy, `lazyPanels`).
 *
 * @param threadId - a thread alone, by its root; null for the room
 * @param newSinceId - the first message the user had not read, if any
 * @param period - only the messages of this period, its chip worded by `label`
 * @param onClose - the user closed it, ours or the assistant's
 */
export function AssistantPanel({
  roomId,
  threadId,
  newSinceId,
  period,
  onClose
}: {
  roomId: string
  threadId: string | null
  newSinceId: string | null
  period?: AssistantRequest['period']
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { colorScheme } = useColorScheme()
  const container = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<State>('loading')
  // A new value runs the Effect again: Retry
  const [attempt, setAttempt] = useState(0)
  // « Insert » only where the user may post: the same rule as the composer
  const { data: room } = useQuery({
    ...roomListQuery(app, accountKey),
    select: rooms => rooms.find(entry => entry.room.id === roomId)?.room
  })
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const mayPost = mayPostIn({
    hasView: true,
    isLanding: false,
    replacedBy: null,
    room,
    ownPowerLevel: permissions?.ownPowerLevel
  })

  // Read at the opening only, never a dependency of the Effect
  const open = useEffectEvent((element: HTMLElement, signal: AbortSignal) => {
    if (!app.openAssistantPanel)
      return Promise.reject(new Error('assistant_unavailable'))
    return app.openAssistantPanel(
      element,
      {
        roomId,
        threadId,
        newSinceId,
        ...(period ? { period } : {}),
        labels: {
          ...(period ? { summarisePeriod: period.label } : {}),
          summariseNew: t('assistantPanel.summariseNew'),
          summarise: t('assistantPanel.summarise'),
          actions: t('assistantPanel.actions'),
          insert: mayPost ? t('assistantPanel.insert') : null
        },
        theme: colorScheme === 'dark' ? 'dark' : 'light'
      },
      {
        onReady: () => {
          setState('ready')
        },
        onInsert: text => {
          appendToDraft(draftKey(roomId, threadId), text)
          showToast({ message: t('assistantPanel.inserted') })
        }
      },
      signal
    )
  })
  const close = useEffectEvent(onClose)

  // The frame lives outside React: opened here, removed by the abort of the
  // cleanup. An abort also resolves the promise, which is not a close.
  useEffect(() => {
    const element = container.current
    if (!element) return
    const controller = new AbortController()
    void (async () => {
      try {
        await open(element, controller.signal)
        if (!controller.signal.aborted) close()
      } catch {
        if (!controller.signal.aborted) setState('failed')
      }
    })()
    return () => {
      controller.abort()
    }
  }, [attempt])

  const retry = (): void => {
    setState('loading')
    setAttempt(count => count + 1)
  }
  return (
    <AssistantFrame
      data-testid="assistant-panel"
      frameRef={container}
      isReady={state === 'ready'}
      header={
        state === 'ready' ? null : (
          <PaneHeader
            level={1}
            focusKey={`${roomId}:${threadId ?? ''}`}
            title={t('assistantPanel.title')}
            actions={
              <IconAction
                label={t('common.close')}
                data-testid="assistant-panel-close"
                onClick={onClose}
              >
                <Icon icon={Cross} />
              </IconAction>
            }
          />
        )
      }
      status={
        state === 'loading' ? (
          <Stack
            padding={3}
            align="center"
            data-testid="assistant-panel-loading"
          >
            <CircularProgress size={24} aria-label={t('common.loading')} />
          </Stack>
        ) : state === 'failed' ? (
          <Stack
            padding={3}
            gap={1}
            align="center"
            textAlign="center"
            data-testid="assistant-panel-failed"
          >
            <Typography role="alert" variant="body2">
              {t('assistantPanel.failed')}
            </Typography>
            <Button
              size="small"
              data-testid="assistant-panel-retry"
              onClick={retry}
            >
              {t('common.retry')}
            </Button>
          </Stack>
        ) : null
      }
    />
  )
}
