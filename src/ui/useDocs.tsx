import { useCallback, useState, type ReactElement } from 'react'

import { docsDraftOf, isDocsLink } from '@/domain/docs'
import { type Message } from '@/domain/message'
import { messageLink } from '@/domain/permalink'

import { type DocsEnd, type DocsRequest } from './DocsDialog'
import { showRefusedTab } from './RefusedTabNotice'
import { useChatApp } from './chatAppContext'
import { openTab, signInThenOpen } from './intentTab'
import { DocsDialog } from './lazyPanels'
import { showToast } from './toasts'
import { type Translate, useI18n } from './useI18n'

/** « Create a document » in the menu of a message, and the links to Docs. */
export interface Docs {
  /**
   * The item of that message, given the text selected in it when the menu
   * opened; undefined without Twake Docs, and on a message with no text, not
   * on the server (its link would not open it) or that cannot be read.
   */
  actionFor: (
    message: Message
  ) => ((event: MouseEvent, selection: string) => void) | undefined
  /**
   * Opens the link in Docs, in a dialog, and says so (true: the link is then
   * not followed). False for any link that is not a document of Docs, and
   * without Twake Docs.
   */
  openLink: (href: string) => boolean
  /** The dialog of Docs, open. */
  dialog: ReactElement | null
}

/**
 * « Create a document » from a message and Docs links, only with
 * TWAKE_DOCS_URL and the stack of the workplace: the intent CREATE of Twake
 * Docs makes the document from the selected text (or the message) and a link
 * back to the message, then the intent OPEN shows it in the same dialog; a
 * click on a link `<docs>/docs/<id>` opens it the same way. Not signed in to
 * the Twake SSO in this page, the click signs in first (D672).
 *
 * How it works: keeps the request of the open dialog, built at the click.
 * When Docs cannot show a link, it opens in a tab; when it cannot make the
 * document, a toast says so.
 *
 * Used by: useMessageActions (the timeline and the threads), SharedLinkRow.
 */
export function useDocs(roomId: string): Docs {
  const { t } = useI18n()
  const { app, twakeDocsUrl } = useChatApp()
  const docs = twakeDocsUrl ? app.docs : null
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
            fail(t, next)
          }
        )
    },
    [docs, t]
  )
  const actionFor = useCallback(
    (message: Message) => {
      if (!docs || !canBecomeDocument(message)) return undefined
      return (_event: MouseEvent, selection: string): void => {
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
    [docs, roomId, show, t]
  )
  const openLink = useCallback(
    (href: string): boolean => {
      if (!docs || !isDocsLink(href, twakeDocsUrl ?? null)) return false
      show({ kind: 'open', url: href })
      return true
    },
    [docs, show, twakeDocsUrl]
  )

  const end = (outcome: DocsEnd = 'closed'): void => {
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

function canBecomeDocument(message: Message): boolean {
  return (
    message.sendStatus === 'sent' &&
    !message.undecryptable &&
    !message.notice &&
    message.text.trim() !== ''
  )
}

/** Docs could not show: a link opens in a tab, a document is not made. */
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
