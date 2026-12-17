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
  const [attempt, setAttempt] = useState(0)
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
