import { useState, type ReactElement } from 'react'

import { EmptyConversation } from '@/ds/EmptyConversation/EmptyConversation'
import { PromptButtons } from '@/ds/PromptButtons/PromptButtons'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

const PROMPTS = ['agenda', 'mails', 'files', 'tasks', 'access'] as const

export function AssistantOnboarding({
  roomId,
  isInline = false
}: {
  roomId: string
  isInline?: boolean
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [isSending, setIsSending] = useState(false)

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
