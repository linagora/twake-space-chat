import { useEffect, useEffectEvent, useState } from 'react'

/** What the form of another app tells while it shows in Chat. */
interface IntentFormEvents {
  onReady: () => void
  onHideCross: () => void
}

/**
 * The form of another Twake app (a Cozy intent) in the box of a dialog:
 * whether it shows, and whether it draws its own close button.
 *
 * How it works: one Effect asks the port for the form, an outside system,
 * once the box and what the form opens with are there, and removes it when
 * the dialog goes (`stop`); after that nothing more is told.
 * `useEffectEvent` gives the Effect the latest callbacks without asking
 * again: only a new `port`, `container` or `input` does.
 *
 * Used by: MeetingDialog, TaskDialog.
 *
 * @param port - the adapter of the app; null: none, no form
 * @param input - what the form opens with, the same object while the dialog
 *   is open; undefined: not read yet
 * @param show - asks the port for the form
 * @param on - `result`: what the form gave back; `unavailable`: it failed
 */
export function useIntentForm<Port extends { stop: () => void }, Input, Result>(
  port: Port | null,
  container: HTMLDivElement | null,
  input: Input | undefined,
  show: (
    port: Port,
    container: HTMLDivElement,
    input: Input,
    events: IntentFormEvents
  ) => Promise<Result>,
  on: { result: (result: Result) => void; unavailable: () => void }
): { isReady: boolean; isCrossHidden: boolean } {
  const [isReady, setIsReady] = useState(false)
  const [isCrossHidden, setIsCrossHidden] = useState(false)
  const ask = useEffectEvent(show)
  const tellResult = useEffectEvent(on.result)
  const tellUnavailable = useEffectEvent(on.unavailable)
  useEffect(() => {
    if (!port || !container || input === undefined) return
    let isCurrent = true
    ask(port, container, input, {
      onReady: () => {
        if (isCurrent) setIsReady(true)
      },
      onHideCross: () => {
        if (isCurrent) setIsCrossHidden(true)
      }
    })
      .then(result => {
        if (isCurrent) tellResult(result)
        return result
      })
      .catch(() => {
        if (isCurrent) tellUnavailable()
      })
    return () => {
      isCurrent = false
      port.stop()
    }
  }, [port, container, input])
  return { isReady, isCrossHidden }
}
