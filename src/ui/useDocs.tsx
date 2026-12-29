import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement
} from 'react'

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
  const [request, setShown] = useState<DocsRequest | null>(null)
  // The request shown, and the one waiting for the sign-in: the room may be
  // left meanwhile, when this owner goes away
  const shown = useRef<DocsRequest | null>(null)
  const signingIn = useRef<DocsRequest | null>(null)
  const isMounted = useRef(true)
  const setRequest = useCallback((next: DocsRequest | null): void => {
    shown.current = next
    setShown(next)
  }, [])

  useEffect(() => {
    isMounted.current = true
    return () => {
      isMounted.current = false
      const left = signingIn.current ?? shown.current
      signingIn.current = null
      if (left?.kind === 'create') {
        app.tracking.trackUiAction({
          name: 'doc_form_closed',
          outcome: 'cancelled'
        })
      }
    }
  }, [app])

  const show = useCallback(
    (next: DocsRequest): void => {
      if (!docs) return
      if (docs.isSignedIn()) setRequest(next)
      else {
        signingIn.current = next
        signInThenOpen(
          docs,
          () => {
            signingIn.current = null
            if (isMounted.current) setRequest(next)
          },
          () => {
            signingIn.current = null
            if (!isMounted.current) return
            if (next.kind === 'create') {
              app.tracking.trackUiAction({
                name: 'doc_form_closed',
                outcome: 'unavailable'
              })
            }
            fail(t, next)
          }
        )
      }
    },
    [app, docs, setRequest, t]
  )
  const actionFor = useCallback(
    (message: Message) => {
      if (!docs || !canBecomeDocument(message)) return undefined
      return (event: MouseEvent, selection: string): void => {
        // One sign-in at a time: a second click would open a second creation
        if (signingIn.current) return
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
      if (signingIn.current) return true
      app.tracking.trackUiAction({ name: 'doc_link_opened' })
      show({ kind: 'open', url: href })
      return true
    },
    [app, docs, show, twakeDocsUrl]
  )

  // Without an outcome: the notice of a dialog whose code did not load
  const end = (outcome: DocsEnd = 'unavailable'): void => {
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
      <DocsDialog key={request.kind} request={request} onClose={end} />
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
