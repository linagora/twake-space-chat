import { useQuery } from '@tanstack/react-query'
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'

import { Cross, Dash, Icon } from '@linagora/twake-icons'
import { ButtonBase } from '@linagora/twake-mui'

import { isRecord } from '@/domain/json'
import { IconAction } from '@/ds/IconAction/IconAction'

import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { chatViewQuery } from './queries'
import { useI18n } from './useI18n'

const IntentDockMinimize = createContext<(() => void) | null>(null)

export interface IntentDockClient {
  onData: (listener: (data: unknown) => void) => () => void
  sendResult: (result: unknown) => void
}

/** The same mounted conversation stays behind its avatar while docked. */
export function IntentDock({
  roomId,
  fallbackName,
  client,
  children
}: {
  roomId: string
  fallbackName: string | null
  client: IntentDockClient | null
  children: ReactNode
}): ReactElement {
  const [{ isMinimized, focusAvatar, focusConversation }, setDock] = useState({
    isMinimized: false,
    focusAvatar: false,
    focusConversation: false
  })
  const conversation = useRef<HTMLDivElement>(null)
  useEffect(() => {
    return client?.onData(data => {
      if (isRecord(data) && typeof data.chatDockMinimized === 'boolean') {
        const focused = document.hasFocus()
          ? document.activeElement?.getAttribute('data-testid')
          : null
        setDock({
          isMinimized: data.chatDockMinimized,
          focusAvatar:
            data.chatDockMinimized && focused === 'direct-chat-intent-minimize',
          focusConversation:
            !data.chatDockMinimized && focused === 'direct-chat-intent-restore'
        })
      }
    })
  }, [client])
  useEffect(() => {
    if (isMinimized || !focusConversation) return
    conversation.current
      ?.querySelector<HTMLElement>(
        '[data-testid="direct-chat-intent-minimize"]'
      )
      ?.focus({ preventScroll: true })
  }, [isMinimized, focusConversation])
  if (!client) return <>{children}</>
  return (
    <IntentDockMinimize.Provider
      value={() => {
        client.sendResult({ chatDockAction: 'minimize' })
      }}
    >
      <div ref={conversation} className={isMinimized ? 'u-hide' : 'u-dc'}>
        {children}
      </div>
      {isMinimized && (
        <RestoreChatAvatar
          roomId={roomId}
          fallbackName={fallbackName}
          focusAvatar={focusAvatar}
          onRestore={() => {
            client.sendResult({ chatDockAction: 'restore' })
          }}
        />
      )}
    </IntentDockMinimize.Provider>
  )
}

export function IntentWindowActions({
  onClose
}: {
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const minimize = useContext(IntentDockMinimize)
  return (
    <>
      {minimize && (
        <IconAction
          label={t('intent.minimizeChat')}
          onClick={minimize}
          data-testid="direct-chat-intent-minimize"
        >
          <Icon icon={Dash} />
        </IconAction>
      )}
      <IconAction
        label={t('common.close')}
        onClick={onClose}
        data-testid="direct-chat-intent-close"
      >
        <Icon icon={Cross} />
      </IconAction>
    </>
  )
}

function RestoreChatAvatar({
  roomId,
  fallbackName,
  focusAvatar,
  onRestore
}: {
  roomId: string
  fallbackName: string | null
  focusAvatar: boolean
  onRestore: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data } = useQuery(chatViewQuery(app, accountKey, roomId))
  const name = data?.info.name ?? fallbackName ?? ''
  const restoreButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (focusAvatar) restoreButton.current?.focus({ preventScroll: true })
  }, [focusAvatar])
  return (
    <ButtonBase
      ref={restoreButton}
      aria-label={t('intent.restoreChat', { name })}
      className="u-w-100 u-h-100"
      data-testid="direct-chat-intent-restore"
      onClick={onRestore}
    >
      <PersonAvatar
        name={name}
        mxcUrl={data?.info.avatarUrl ?? null}
        size={48}
        inButton
      />
    </ButtonBase>
  )
}
