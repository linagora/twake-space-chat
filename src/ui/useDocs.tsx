import { useCallback, useState, type ReactElement } from 'react'

import { docsDraftOf, isDocsLink } from '@/domain/docs'
import { type Message } from '@/domain/message'
import { messageLink } from '@/domain/permalink'

import { type DocsEnd, type DocsRequest } from './DocsDialog'
import { showRefusedTab } from './RefusedTabNotice'
import { inputOf } from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { openTab, signInThenOpen } from './intentTab'
import { DocsDialog } from './lazyPanels'
import { showToast } from './toasts'
import { type Translate, useI18n } from './useI18n'

export interface Docs {
  actionFor: (
    message: Message
  ) => ((event: MouseEvent, selection: string) => void) | undefined
  openLink: (href: string) => boolean
  dialog: ReactElement | null
}

export function useDocs(roomId: string): Docs {
  const { t } = useI18n()
  const { app, twakeDocsUrl } = useChatApp()
  const docs = app.docs
  const [request, setRequest] = useState<DocsRequest | null>(null)

  const show = useCallback(
    (next: DocsRequest): void => {
      if (!docs) return
      if (docs.isSignedIn()) setRequest(next)
      else
        signInThenOpen(
          docs,
          () => {
            setRequest(next)
          },
          () => {
            if (next.kind === 'create') {
              app.tracking.trackUiAction({
                name: 'doc_form_closed',
                outcome: 'unavailable'
              })
            }
            fail(t, next)
          }
        )
    },
    [app, docs, t]
  )
  const actionFor = useCallback(
    (message: Message) => {
      if (!docs || !canBecomeDocument(message)) return undefined
      return (event: MouseEvent, selection: string): void => {
        app.tracking.trackUiAction({
          name: 'doc_form_opened',
          input: inputOf(event)
        })
        show({
          kind: 'create',
          draft: docsDraftOf({
            text: selection || message.text,
            link: messageLink(window.location.origin, roomId, message.id),
            label: t('docs.fromMessage')
          })
        })
      }
    },
    [app, docs, roomId, show, t]
  )
  const openLink = useCallback(
    (href: string): boolean => {
      if (!docs || !isDocsLink(href, twakeDocsUrl ?? null)) return false
      app.tracking.trackUiAction({ name: 'doc_link_opened' })
      show({ kind: 'open', url: href })
      return true
    },
    [app, docs, show, twakeDocsUrl]
  )

  const end = (outcome: DocsEnd = 'closed'): void => {
    if (request?.kind === 'create') {
      app.tracking.trackUiAction({
        name: 'doc_form_closed',
        outcome: creationOutcome(outcome)
      })
    }
    if (typeof outcome === 'object') {
      setRequest({ kind: 'open', url: outcome.url })
      return
    }
    setRequest(null)
    if (outcome === 'unavailable' && request) fail(t, request)
  }
  return {
    actionFor,
    openLink,
    dialog: request ? (
      <DocsDialog key={request.kind} request={request} onEnd={end} />
    ) : null
  }
}

function creationOutcome(
  end: DocsEnd
): 'created' | 'cancelled' | 'unavailable' {
  if (typeof end === 'object') return 'created'
  return end === 'closed' ? 'cancelled' : 'unavailable'
}

function canBecomeDocument(message: Message): boolean {
  return (
    message.sendStatus === 'sent' &&
    !message.undecryptable &&
    !message.notice &&
    message.text.trim() !== ''
  )
}

function fail(t: Translate, request: DocsRequest): void {
  if (request.kind === 'open') {
    // Not within the click any more: a refused tab is offered as a link
    openTab(Promise.resolve(request.url), url => {
      showRefusedTab({
        message: t('docs.unavailable'),
        openLabel: t('docs.openDocs'),
        testId: 'docs-tab-refused',
        linkTestId: 'docs-open-docs',
        url
      })
    })
    return
  }
  showToast({ message: t('docs.createFailed'), testId: 'docs-create-failed' })
}
