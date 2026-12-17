import { useEffect, type RefObject } from 'react'

import { useOverlayWindow } from '@linagora/twake-mui'

import {
  createRageDetector,
  inputOf,
  RAGE_WINDOW_MS,
  resolveClickTarget,
  type RageBurst
} from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { watchDialogs } from './watchDialogs'

export function usePageCapture(view: RefObject<string>): void {
  const { app } = useChatApp()
  const overlayWindow = useOverlayWindow()
  useEffect(() => {
    const windows =
      overlayWindow && overlayWindow !== window
        ? [window, overlayWindow]
        : [window]
    const rage = createRageDetector()
    let rageTimer: ReturnType<typeof setTimeout> | undefined
    const tellRage = (burst: RageBurst | null): void => {
      if (burst)
        app.tracking.trackUiAction({ name: 'ui_rage_clicked', ...burst })
    }
    const onClick = (event: MouseEvent): void => {
      const hit = resolveClickTarget(event.target)
      if (!hit) return
      app.tracking.trackUiAction({
        name: 'ui_clicked',
        ...hit,
        view: view.current,
        input: inputOf(event)
      })
      if (hit.target === 'unknown') return
      tellRage(rage.click(hit.target, view.current, performance.now()))
      clearTimeout(rageTimer)
      rageTimer = setTimeout(() => {
        tellRage(rage.flush())
      }, RAGE_WINDOW_MS)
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
      clearTimeout(rageTimer)
      tellRage(rage.flush())
    }
  }, [app, overlayWindow, view])
}
