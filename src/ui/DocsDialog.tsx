import { useState, type ReactElement } from 'react'

import { type CreatedDoc, type DocsDraft } from '@/domain/docs'
import { IntentDialog } from '@/ds/IntentDialog/IntentDialog'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'
import { useIntentForm } from './useIntentForm'

export type DocsRequest =
  { kind: 'create'; draft: DocsDraft } | { kind: 'open'; url: string }

export type DocsEnd = CreatedDoc | 'closed' | 'unavailable'

export function DocsDialog({
  request,
  onClose
}: {
  request: DocsRequest
  onClose: (end?: DocsEnd) => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const { isReady, isCrossHidden } = useIntentForm(
    app.docs,
    container,
    request,
    async (docs, box, asked, events) => {
      if (asked.kind === 'create') return docs.create(box, asked.draft, events)
      await docs.open(box, asked.url, events)
      return null
    },
    {
      result: doc => {
        onClose(doc ?? 'closed')
      },
      unavailable: () => {
        onClose('unavailable')
      }
    }
  )
  return (
    <IntentDialog
      open
      name="docs"
      title={request.kind === 'create' ? t('docs.create') : t('docs.title')}
      error={null}
      onClose={() => {
        onClose('closed')
      }}
      onContainer={setContainer}
      loadingLabel={isReady ? undefined : t('common.loading')}
      closeButton={{
        label: t('common.close'),
        isShown: request.kind === 'open' || !isCrossHidden
      }}
    />
  )
}
