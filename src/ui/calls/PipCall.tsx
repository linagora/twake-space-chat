import createCache, { type EmotionCache } from '@emotion/cache'
import { CacheProvider } from '@emotion/react'
import { useEffect, useEffectEvent, useState, type ReactElement } from 'react'
import { createPortal } from 'react-dom'

import { useChatApp } from '../chatAppContext'
import { CallView } from '../lazyPanels'
import { popCall } from './callPlacement'
import { readWindow } from './callWindowStorage'
import { copyStyles, followRoot } from './pipDocument'
import {
  pictureInPicture,
  popOutCall,
  setPopOutOpener,
  type PopOutInput
} from './popOut'
import { useCallRoomId } from './useCall'

// ponytail: kept for PipCall.spec, which reaches the opener through this module
export { popOutCall } from './popOut'

/** Chrome calls it when the user leaves the tab of a call (Chrome 120). */
function setTabSwitchHandler(handler: (() => void) | null): void {
  try {
    navigator.mediaSession.setActionHandler(
      'enterpictureinpicture' as MediaSessionAction,
      handler
    )
  } catch {
    // ponytail: a browser without the action (or the session): nothing pops out
  }
}

interface PoppedOut {
  window: Window
  /** Emotion inserts there the styles of what is first drawn in the window. */
  cache: EmotionCache
}

/**
 * Opens the window when the user leaves the tab or asks for it from the menu
 * of the window of the call (`popOutCall`), while a call lasts: at the
 * size of the window of the call, styled as the page. Its `pagehide` (closed
 * by the user, or by Chrome when the tab is back) is the one way back in; the
 * end of the call closes it.
 */
function usePoppedOutWindow(callRoomId: string | null): PoppedOut | null {
  const { app } = useChatApp()
  const [poppedOut, setPoppedOut] = useState<PoppedOut | null>(null)
  // Effect Events: the app and the state read at the event are no reason to
  // set the handler of the tab switch again
  const track = (
    roomId: string,
    change: 'popped_out' | 'popped_in',
    input: PopOutInput
  ): void => {
    app.tracking.trackUiAction({
      name: 'call_window_changed',
      roomId,
      change,
      input
    })
  }
  const onOpened = useEffectEvent(
    (roomId: string, opened: Window, input: PopOutInput) => {
      copyStyles(document, opened.document)
      popCall(roomId)
      track(roomId, 'popped_out', input)
      setPoppedOut({
        window: opened,
        // First in the head, as in the page (its insertion point): the
        // global sheets copied after it win the ties
        cache: createCache({
          key: 'pip',
          container: opened.document.head,
          prepend: true
        })
      })
    }
  )
  const onClosed = useEffectEvent((roomId: string) => {
    popCall(null)
    // ponytail: closed by the user or by the browser, never told apart
    track(roomId, 'popped_in', 'auto')
    setPoppedOut(null)
  })
  useEffect(() => {
    const pip = pictureInPicture()
    if (callRoomId === null || pip === null) return
    let opened: Window | null = null
    let isOver = false
    const open = async (input: PopOutInput): Promise<void> => {
      const { width, height } = readWindow()
      try {
        // Asked before any wait: the browser lets the window open only during
        // the event (the tab switch, or the click on Firefox)
        opened = await pip.requestWindow({ width, height })
      } catch {
        // ponytail: refused (no permission, a frame): the call stays put
        return
      }
      if (isOver) {
        opened.close()
        return
      }
      // The one way back in: closed by the user, or by Chrome at the tab
      opened.addEventListener('pagehide', () => {
        onClosed(callRoomId)
      })
      onOpened(callRoomId, opened, input)
    }
    setPopOutOpener(input => {
      if (!pip.window) void open(input)
    })
    setTabSwitchHandler(() => {
      popOutCall('auto')
    })
    return () => {
      isOver = true
      // ponytail: one PipCall; React runs this before the next setup
      setPopOutOpener(null)
      setTabSwitchHandler(null)
      opened?.close()
    }
  }, [callRoomId])
  useEffect(
    () =>
      poppedOut ? followRoot(document, poppedOut.window.document) : undefined,
    [poppedOut]
  )
  return poppedOut
}

/**
 * The call out of the tab, in a window of the browser that stays over the
 * other tabs (Document Picture-in-Picture, D618): Chrome asks for it when the
 * user switches tabs during a call, and closes it when the tab is back. While
 * out, the room and the window of the page (FloatingCall, D571) draw nothing,
 * so the call shows once. Without the API (Firefox, Safari) nothing changes.
 *
 * How it works: the media session handler `enterpictureinpicture` opens the
 * window; the call is rendered into its document with `createPortal`, under
 * an Emotion cache of that document so its styles land there too.
 *
 * Its chunk is loaded only during a call (`PipCall` of lazyPanels, mounted by
 * FramedShell while `useCallRoomId` is set): the auto pop out needs the
 * handler only once there is a call, and the menu of FloatingCall reaches the
 * opener through `popOut`.
 *
 * Used by: FramedShell (AppFrame) through lazyPanels, beside FloatingCall.
 */
export function PipCall(): ReactElement | null {
  const callRoomId = useCallRoomId()
  const poppedOut = usePoppedOutWindow(callRoomId)
  if (poppedOut === null || callRoomId === null) return null
  return createPortal(
    <CacheProvider value={poppedOut.cache}>
      <CallView roomId={callRoomId} fills="always" />
    </CacheProvider>,
    poppedOut.window.document.body
  )
}
