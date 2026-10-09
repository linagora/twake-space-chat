import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { messageLink } from '@/domain/permalink'
import { type Result } from '@/domain/result'

/**
 * Copies the link of a message. `link` is given back in both cases: when the
 * browser refuses the clipboard, the screen shows it to copy by hand.
 */
export type CopyMessageLink = (
  roomId: string,
  messageId: string,
  input: InputMethod
) => Promise<Result<'clipboard_refused'> & { link: string }>

export function makeCopyMessageLink(deps: {
  analytics: Analytics
  writeText: (text: string) => Promise<void>
  /** Where Twake Chat is served: the link opens the message there. */
  origin: () => string
}): CopyMessageLink {
  const { analytics, writeText, origin } = deps

  return async (roomId, messageId, input) => {
    const link = messageLink(origin(), roomId, messageId)
    try {
      await writeText(link)
    } catch {
      analytics.track({
        name: 'message_link_copy_failed',
        roomId,
        errorCode: 'clipboard_refused'
      })
      return { ok: false, error: 'clipboard_refused', link }
    }
    analytics.track({ name: 'message_link_copied', roomId, input })
    return { ok: true, link }
  }
}
