import { useMutation } from '@tanstack/react-query'
import { useEffect, useState, type ReactElement } from 'react'

import {
  FormControlLabel,
  FormLabel,
  Radio,
  RadioGroup
} from '@linagora/twake-mui'

import { type CallBackgroundEffect } from '@/domain/call'

import { useChatApp } from '../chatAppContext'
import { useI18n } from '../useI18n'

const CHOICES = [
  ['none', 'call.backgroundNone'],
  ['blur-light', 'call.backgroundBlurLight'],
  ['blur-strong', 'call.backgroundBlurStrong']
] as const

/**
 * The background of the camera, picked on the screen before a call: none, light
 * blur or strong blur. Nothing where the browser cannot process the camera, and
 * nothing while that is not known (it loads the media of calls, which is lazy).
 * No camera preview in v1.
 * Used by: PreCallDialog.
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
  return isSupported ? <BackgroundChoices /> : null
}

/**
 * The radios. A pick is kept by the browser at once (the use case stores it),
 * so the call starts with it. A mutation sends the pick; a refusal puts the
 * choice back and says so.
 */
function BackgroundChoices(): ReactElement {
  const { t } = useI18n()
  const controls = useChatApp().app.calls.callControls
  const [effect, setEffect] = useState<CallBackgroundEffect>(
    () => controls?.media.backgroundEffect() ?? 'none'
  )
  const [isRefused, setIsRefused] = useState(false)
  const pick = useMutation({
    mutationFn: async (picked: CallBackgroundEffect) =>
      (await controls?.setBackgroundEffect(picked, 'pointer')) ?? false,
    onSuccess: isKept => {
      setIsRefused(!isKept)
      if (!isKept) setEffect(controls?.media.backgroundEffect() ?? 'none')
    }
  })
  return (
    <RadioGroup
      aria-labelledby="pre-call-background"
      value={effect}
      onChange={(_event, value) => {
        const picked = value as CallBackgroundEffect
        setEffect(picked)
        pick.mutate(picked)
      }}
    >
      <FormLabel id="pre-call-background" error={isRefused}>
        {isRefused ? t('call.error.media_failed') : t('call.background')}
      </FormLabel>
      {CHOICES.map(([value, key]) => (
        <FormControlLabel
          key={value}
          value={value}
          control={
            <Radio
              slotProps={{
                input: {
                  'data-testid': `pre-call-background-${value}`
                } as object
              }}
            />
          }
          label={t(key)}
        />
      ))}
    </RadioGroup>
  )
}
