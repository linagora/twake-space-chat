import { useState, type ReactElement } from 'react'

import { type CreatedDoc, type DocsDraft } from '@/domain/docs'
import { IntentDialog } from '@/ds/IntentDialog/IntentDialog'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'
import { useIntentForm } from './useIntentForm'

/** What Twake Docs shows: the page that makes a document, or one document. */
export type DocsRequest =
  { kind: 'create'; draft: DocsDraft } | { kind: 'open'; url: string }

/**
 * How the dialog ended: the document made, closed (Chat's cross, or Docs),
 * or Docs could not show.
 */
export type DocsEnd = CreatedDoc | 'closed' | 'unavailable'

/**
 * Twake Docs in a dialog of Chat: the cozy-stack intent `CREATE` (a document
 * made from a draft) or `OPEN` (a document, by its link) on
 * `application/vnd.twake.docs`.
 *
 * How it works: `useIntentForm` asks the port `DocsIntents` for the page in
 * the box of the dialog, and removes it when the dialog goes; a progress bar
 * covers the box until Docs says its page shows. The first end reaches
 * `onEnd`. Chat's cross stays shown on an opened document, Docs draws no
 * close button of its own there. Inside Twake Space the dialog is on its
 * overlay, as every intent (D111, D158).
 *
 * Used by: useDocs, lazily.
 */
export function DocsDialog({
  request,
  onEnd
}: {
  /** The same object while the dialog is open: a new one asks again. */
  request: DocsRequest
  /** Without an end (the panel failed to load): closed. */
  onEnd: (end?: DocsEnd) => void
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
        onEnd(doc ?? 'closed')
      },
      unavailable: () => {
        onEnd('unavailable')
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
        onEnd('closed')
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
