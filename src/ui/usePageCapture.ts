import { useEffect, type RefObject } from 'react'

import { useOverlayWindow } from '@linagora/twake-mui'

import { inputOf, resolveClickTarget } from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { watchDialogs } from './watchDialogs'

/**
 * Reports every click on a control (`ui_clicked`) and every dialog closed
 * (`dialog_left`, its visible time), on the page of Chat and on the overlay
 * of Twake Space, where its dialogs render (D111).
 *
 * How it works: listeners and a watch of the body, set up in an Effect for
 * each document. `useOverlayWindow` turns non-null once Twake Space answers,
 * after the start: the Effect then runs again and covers the overlay too.
 * The view under the click is read from `view` at the time of the event.
 *
 * Used by: PageViews.
 */
export function usePageCapture(view: RefObject<string>): void {
  const { app } = useChatApp()
  const overlayWindow = useOverlayWindow()
  useEffect(() => {
    const windows =
      overlayWindow && overlayWindow !== window
        ? [window, overlayWindow]
        : [window]
    const onClick = (event: MouseEvent): void => {
      const hit = resolveClickTarget(event.target)
      if (!hit) return
      app.tracking.trackUiAction({
        name: 'ui_clicked',
        ...hit,
        view: view.current,
        input: inputOf(event)
      })
    }
    const isVisible = (): boolean => document.visibilityState !== 'hidden'
    const watches = windows.map(win => {
      win.document.addEventListener('click', onClick, true)
      return watchDialogs(win, {
        now: () => performance.now(),
        isVisible: isVisible(),
        report: (dialog, durationMs) => {
          app.tracking.trackUiAction({
            name: 'dialog_left',
            dialog,
            view: view.current,
            durationMs
          })
        }
      })
    })
    // Capture phase: before the flush of HttpAnalytics on the same event
    const onVisibility = (): void => {
      watches.forEach(watch => {
        watch.setVisible(isVisible())
      })
    }
    document.addEventListener('visibilitychange', onVisibility, true)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility, true)
      windows.forEach(win => {
        win.document.removeEventListener('click', onClick, true)
      })
      watches.forEach(watch => {
        watch.stop()
      })
    }
  }, [app, overlayWindow, view])
}
