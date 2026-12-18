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

export { popOutCall } from './popOut'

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

function watchClose(
  opened: Window,
  pip: DocumentPictureInPicture,
  openedWith: PopOutInput,
  comeBack: (input: PopOutInput) => void
): (input: PopOutInput) => void {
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

async function adoptAskedWindow(show: (opened: Window) => void): Promise<void> {
  const opened = await takeCallWindow()
  if (opened && !opened.closed) show(opened)
}

interface PoppedOut {
  window: Window
  cache: EmotionCache
  bringBack: () => void
}

function usePoppedOutWindow(callRoomId: string | null): PoppedOut | null {
  const { app } = useChatApp()
  const [poppedOut, setPoppedOut] = useState<PoppedOut | null>(null)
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
    track(roomId, 'popped_in', input)
    setPoppedOut(null)
  })
  useEffect(() => {
    const pip = pictureInPicture()
    if (callRoomId === null) setTabSwitchHandler(null)
    if (callRoomId === null || pip === null) return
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
        opened = await pip.requestWindow({ width, height })
      } catch {
        return
      }
      show(opened, input)
    }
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
      setPopOutOpener(null)
      back?.('auto')
    }
  }, [callRoomId])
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

export function PipCall(): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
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
          void app.calls.callControls?.leave('pointer')
        }}
      />
      {createPortal(
        <CacheProvider value={poppedOut.cache}>
          <CallCover>
            <CallView roomId={callRoomId} fills="always" />
          </CallCover>
        </CacheProvider>,
        poppedOut.window.document.body
      )}
    </>
  )
}
