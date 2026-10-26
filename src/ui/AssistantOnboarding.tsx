import { useState, type ReactElement } from 'react'

import { EmptyConversation } from '@/ds/EmptyConversation/EmptyConversation'
import { PromptButtons } from '@/ds/PromptButtons/PromptButtons'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/** What the assistant does, one first request each (D153). */
const PROMPTS = ['agenda', 'mails', 'files', 'tasks', 'access'] as const

/**
 * The empty conversation with the assistant of the user: what it does, and
 * a first request a press sends as the user would type it. Its first access
 * to an application asks the agreement of the user, « Yes » / « No » (D96):
 * the harness asks, not this card.
 */
export function AssistantOnboarding({
  roomId,
  onClick,
  isInline = false
}: {
  roomId: string
  onClick: () => void
  /** Above the messages of a conversation that has some. */
  isInline?: boolean
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [isSending, setIsSending] = useState(false)

  // A failed send stays in the timeline with its retry, as any message
  const send = async (text: string): Promise<void> => {
    setIsSending(true)
    await app.messages.sendMessage(roomId, text, { input: 'pointer' })
    setIsSending(false)
  }

  return (
    <EmptyConversation
      title={t('assistant.onboarding.title')}
      hint={t('assistant.onboarding.hint')}
      description={t('assistant.onboarding.description')}
      onClick={onClick}
      isInline={isInline}
      action={
        <PromptButtons
          label={t('assistant.onboarding.promptsLabel')}
          prompts={PROMPTS.map(key => ({
            key,
            label: t(`assistant.onboarding.chip.${key}`),
            text: t(`assistant.onboarding.prompt.${key}`)
          }))}
          note={t('assistant.onboarding.consent')}
          isDisabled={isSending}
          onPick={text => {
            void send(text)
          }}
        />
      }
    />
  )
}
