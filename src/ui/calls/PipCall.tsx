import createCache, { type EmotionCache } from '@emotion/cache'
import { CacheProvider } from '@emotion/react'
import { useEffect, useEffectEvent, useState, type ReactElement } from 'react'
import { createPortal } from 'react-dom'

import { Icon } from '@linagora/twake-icons'

import { CallCover } from '@/ds/CallLayout/CallLayout'
import { CallOutBand } from '@/ds/CallWindow/CallWindow'
import { CallEnd, PictureInPicture } from '@/ds/icons'

import { useChatApp } from '../chatAppContext'
import { CallView } from '../lazyPanels'
import { useI18n } from '../useI18n'
import { popCall } from './callPlacement'
import { readWindow } from './callWindowStorage'
import { copyStyles, followRoot } from './pipDocument'
import {
  pictureInPicture,
  popOutCall,
  setPopOutOpener,
  takeCallWindow,
  type DocumentPictureInPicture,
  type PopOutInput
} from './popOut'
import { useCallRoomId, useFrameState } from './useCall'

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

/**
 * The way back in of an open window, run once whatever ends it: its
 * `pagehide` (closed by the user), the return to the tab (`visibilitychange`
 * to visible), a close found when the page gets the focus (Arc closes it with
 * no `pagehide`, 2026-11-09), or a call of what it returns (bring back, end of
 * the call). Each closes the window, except the return to the tab for a
 * window opened from the menu.
 *
 * Rule: the return to the tab closes only a window opened with `'auto'` (the
 * tab switch), which Chrome closes itself. A window opened by the menu
 * (`'pointer'`) stays: Arc hides the tab for an instant while the user is in
 * the call, and `check` still brings the call back if the window vanished
 * without a word. A focus alone leaves an open window out.
 *
 * Used by: usePoppedOutWindow.
 */
function watchClose(
  opened: Window,
  pip: DocumentPictureInPicture,
  openedWith: PopOutInput,
  comeBack: (input: PopOutInput) => void
): (input: PopOutInput) => void {
  // Once: close() then says `pagehide`, while a vanished window says nothing
  let isBack = false
  const back = (input: PopOutInput): void => {
    if (isBack) return
    isBack = true
    window.removeEventListener('focus', check)
    document.removeEventListener('visibilitychange', onShown)
    comeBack(input)
    opened.close()
  }
  const check = (): void => {
    if (opened.closed || pip.window === null) back('auto')
  }
  const onShown = (): void => {
    if (document.visibilityState === 'visible' && openedWith === 'auto')
      back('auto')
    else check()
  }
  opened.addEventListener('pagehide', () => {
    back('auto')
  })
  window.addEventListener('focus', check)
  document.addEventListener('visibilitychange', onShown)
  return back
}

/**
 * Hands the window the click that joined asked for (« Pop calls out into a
 * window », `takeCallWindow`) to `show`, once the browser gave it. None, or
 * closed by the user meanwhile: the call stays in the page.
 *
 * Used by: usePoppedOutWindow.
 */
async function adoptAskedWindow(show: (opened: Window) => void): Promise<void> {
  const opened = await takeCallWindow()
  if (opened && !opened.closed) show(opened)
}

interface PoppedOut {
  window: Window
  /** Emotion inserts there the styles of what is first drawn in the window. */
  cache: EmotionCache
  /** Closes the window: the call shows in the page again. */
  bringBack: () => void
}

/**
 * Opens the window when the user leaves the tab or asks for it from the menu
 * of the window of the call (`popOutCall`), while a call lasts, or fills the
 * one the click that joined asked for (`takeCallWindow`, « Pop calls out into
 * a window »): at the
 * size of the window of the call, styled as the page. One way back in,
 * `watchClose`, whatever ends the window: the return to the tab, the band of
 * the page (`bringBack`) and the end of the call go through it too.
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
    (
      roomId: string,
      opened: Window,
      input: PopOutInput,
      bringBack: () => void
    ) => {
      copyStyles(document, opened.document)
      popCall(roomId)
      track(roomId, 'popped_out', input)
      setPoppedOut({
        window: opened,
        bringBack,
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
  const onClosed = useEffectEvent((roomId: string, input: PopOutInput) => {
    popCall(null)
    // ponytail: closed by the user or by the browser, never told apart (both
    // 'auto'); 'pointer' is the band of the page
    track(roomId, 'popped_in', input)
    setPoppedOut(null)
  })
  useEffect(() => {
    const pip = pictureInPicture()
    // The handler is cleared when the call ends, never between two rooms of
    // calls: the browser must not see it empty in that gap
    if (callRoomId === null) setTabSwitchHandler(null)
    if (callRoomId === null || pip === null) return
    // The way back in of the window open now, for the end of the call
    let back: ((input: PopOutInput) => void) | null = null
    let isOver = false
    const show = (opened: Window, input: PopOutInput): void => {
      if (isOver) {
        opened.close()
        return
      }
      const backOnce = watchClose(opened, pip, input, how => {
        onClosed(callRoomId, how)
      })
      back = backOnce
      onOpened(callRoomId, opened, input, () => {
        backOnce('pointer')
      })
    }
    const open = async (input: PopOutInput): Promise<void> => {
      const { width, height } = readWindow()
      let opened: Window
      try {
        // Asked before any wait: the browser lets the window open only during
        // the event (the tab switch, or the click on Firefox)
        opened = await pip.requestWindow({ width, height })
      } catch {
        // ponytail: refused (no permission, a frame): the call stays put
        return
      }
      show(opened, input)
    }
    // The window asked by the click that joined: filled now, never a second one
    void adoptAskedWindow(opened => {
      show(opened, 'pointer')
    })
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
      back?.('auto')
    }
  }, [callRoomId])
  // Unmount: nothing may keep the handler
  useEffect(
    () => () => {
      setTabSwitchHandler(null)
    },
    []
  )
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
 * user switches tabs during a call, and closes it when the tab is back; the
 * app makes that the rule for every window, whatever opened it, so that a
 * window hidden but still open (Arc) never keeps the call away. While
 * out, the room and the window of the page (FloatingCall, D571) draw the call
 * no more, so it shows once; the page shows a band in their place instead,
 * that brings it back or hangs up. Without the API (Firefox, Safari) nothing
 * changes.
 *
 * How it works: the media session handler `enterpictureinpicture` opens the
 * window; the call is rendered into its document with `createPortal`, under
 * an Emotion cache of that document so its styles land there too, inside a
 * `CallCover` fixed to the edges of the window, so it fills it at any size.
 *
 * Its chunk is loaded only during a call (`PipCall` of lazyPanels, mounted by
 * FramedShell while `useCallRoomId` is set): the auto pop out needs the
 * handler only once there is a call, and the menu of FloatingCall reaches the
 * opener through `popOut`.
 *
 * Used by: FramedShell (AppFrame) through lazyPanels, beside FloatingCall.
 */
export function PipCall(): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  // A frame of Meet never moves: out of the tab is the native call only (D657)
  const nativeRoomId = useCallRoomId()
  const callRoomId = useFrameState() === 'none' ? nativeRoomId : null
  const poppedOut = usePoppedOutWindow(callRoomId)
  if (poppedOut === null || callRoomId === null) return null
  return (
    <>
      <CallOutBand
        label={t('call.poppedOut')}
        icon={<Icon icon={PictureInPicture} />}
        backLabel={t('call.bringBack')}
        onBack={poppedOut.bringBack}
        leaveLabel={t('call.leave')}
        leaveIcon={<Icon icon={CallEnd} />}
        onLeave={() => {
          // As the hang up of CallView (no controls, no call to be out of): the
          // end of the call closes the window
          void app.calls.callControls?.leave('pointer')
        }}
      />
      {createPortal(
        <CacheProvider value={poppedOut.cache}>
          {/* The stage fills only a flex box of a set size: the cover is fixed
              to the edges of the window, so the call follows its resizing */}
          <CallCover>
            <CallView roomId={callRoomId} fills="always" />
          </CallCover>
        </CacheProvider>,
        poppedOut.window.document.body
      )}
    </>
  )
}
