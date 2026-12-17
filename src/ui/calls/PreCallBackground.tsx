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

export function PreCallBackground(): ReactElement | null {
  const { app } = useChatApp()
  const [isSupported, setIsSupported] = useState(false)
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

function BackgroundButton(): ReactElement {
  const { t } = useI18n()
  const controls = useChatApp().app.calls.callControls
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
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
        disableAutoFocusItem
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
