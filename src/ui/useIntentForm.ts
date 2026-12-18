import { useEffect, useEffectEvent, useState } from 'react'

interface IntentFormEvents {
  onReady: () => void
  onHideCross: () => void
}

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
