import { useMutation } from '@tanstack/react-query'
import { useEffect, useState, type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import { Menu } from '@linagora/twake-mui'

import { type CallBackgroundEffect } from '@/domain/call'
import { CameraPreviewButton } from '@/ds/CameraPreview/CameraPreview'
import { ImageCircleAi } from '@/ds/icons'

import { useChatApp } from '../chatAppContext'
import { showToast } from '../toasts'
import { useI18n } from '../useI18n'
import { CallBackgroundChoices } from './CallDeviceMenu'

/**
 * The background of the camera, picked on the screen before a call: a button
 * over the bottom right of the camera tile, as the effects of the pre-join of
 * Meet, that opens the menu of the three backgrounds (the items of the arrow
 * of the camera in a call, CallBackgroundChoices). Nothing where the browser
 * cannot process the camera, and nothing while that is not known (it loads
 * the media of calls, which is lazy).
 * Used by: PreCallDialog (the `corner` of its CameraPreview).
 */
export function PreCallBackground(): ReactElement | null {
  const { app } = useChatApp()
  const [isSupported, setIsSupported] = useState(false)
  // A capability of this browser, not data of the server: an Effect that
  // synchronises with it, dropped if the dialog closes first
  useEffect(() => {
    const abort = new AbortController()
    void (async (): Promise<void> => {
      const media = app.calls.callControls?.media
      const isOk = (await media?.supportsBackgroundEffect()) ?? false
      if (!abort.signal.aborted) setIsSupported(isOk)
    })().catch(() => undefined)
    return () => {
      abort.abort()
    }
  }, [app])
  return isSupported ? <BackgroundButton /> : null
}

/**
 * The button and its menu. The effect kept by the browser is read when the
 * menu opens, so the checked item is always the kept one, after a refused
 * pick too. A pick closes the menu and is kept at once (the use case stores
 * it and the media shows it in the open preview), so the call starts with
 * it; a refusal is a toast.
 */
function BackgroundButton(): ReactElement {
  const { t } = useI18n()
  const controls = useChatApp().app.calls.callControls
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  // Kept apart from the anchor: the checked item stays while the menu fades
  const [current, setCurrent] = useState<CallBackgroundEffect>('none')
  const sayRefused = (): void => {
    showToast({ message: t('call.error.media_failed'), isError: true })
  }
  const pick = useMutation({
    mutationFn: async (picked: CallBackgroundEffect) =>
      (await controls?.setBackgroundEffect(picked, 'pointer')) ?? false,
    onSuccess: isKept => {
      if (!isKept) sayRefused()
    },
    onError: sayRefused
  })
  const close = (): void => {
    setAnchor(null)
  }
  return (
    <>
      <CameraPreviewButton
        label={t('call.background')}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        data-testid="precall-background"
        onClick={event => {
          setCurrent(controls?.media.backgroundEffect() ?? 'none')
          setAnchor(event.currentTarget)
        }}
      >
        <Icon icon={ImageCircleAi} />
      </CameraPreviewButton>
      <Menu
        anchorEl={anchor}
        open={anchor !== null}
        onClose={close}
        // Its items are drawn by a component: the focus goes to the list,
        // the arrow keys walk them (as the menus of CallStage)
        disableAutoFocusItem
        // Above the button: it is low in the dialog
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <CallBackgroundChoices
          current={current}
          idPrefix="pre-call-background"
          onPick={picked => {
            close()
            pick.mutate(picked)
          }}
        />
      </Menu>
    </>
  )
}
