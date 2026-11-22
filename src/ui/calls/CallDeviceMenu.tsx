import { type ReactElement } from 'react'

import { Divider, ListSubheader, MenuItem } from '@linagora/twake-mui'

import {
  type CallBackgroundEffect,
  type CallDeviceKind,
  type CallDevices
} from '@/domain/call'
import { MenuRadio } from '@/ds/MenuRadio/MenuRadio'

import { useI18n } from '../useI18n'

const TITLE_KEY = {
  audioinput: 'call.microphone',
  audiooutput: 'call.speaker',
  videoinput: 'call.camera'
} as const

export interface CallDeviceList extends CallDevices {
  kind: CallDeviceKind
}

const BACKGROUNDS = [
  ['none', 'call.backgroundNone'],
  ['blur-light', 'call.backgroundBlurLight'],
  ['blur-strong', 'call.backgroundBlurStrong']
] as const

/** The choice of the background of the camera, the one in use checked. */
export interface CallBackgroundChoice {
  current: CallBackgroundEffect
  onPick: (effect: CallBackgroundEffect) => void
}

/**
 * The three backgrounds of the camera (none, light blur, strong blur) as the
 * `menuitemradio` of a menu, the one in use checked. A component between the
 * menu and its items: the menu that holds it needs `disableAutoFocusItem`.
 * Used by: CallDeviceMenu (the arrow of the camera in a call, ids
 * `call-background-…`), PreCallBackground (the button over the preview before
 * a call, ids `pre-call-background-…`).
 */
export function CallBackgroundChoices({
  current,
  onPick,
  idPrefix
}: CallBackgroundChoice & {
  /** The start of the static test id of each item. */
  idPrefix: 'call-background' | 'pre-call-background'
}): ReactElement {
  const { t } = useI18n()
  return (
    <>
      {BACKGROUNDS.map(([effect, key]) => (
        <MenuRadio
          key={effect}
          label={t(key)}
          isChecked={current === effect}
          data-testid={`${idPrefix}-${effect}`}
          onClick={() => {
            onPick(effect)
          }}
        />
      ))}
    </>
  )
}

/**
 * The devices of a control of the call, by kind, the one in use checked; the
 * background of the camera after them, where the browser can process it.
 * Used by: CallView (the arrows of the microphone and the camera).
 */
export function CallDeviceMenu({
  lists,
  onPick,
  background
}: {
  lists: readonly CallDeviceList[]
  onPick: (kind: CallDeviceKind, deviceId: string) => void
  background?: CallBackgroundChoice
}): ReactElement {
  const { t } = useI18n()
  return (
    <>
      {lists.map(({ kind, devices, activeId }) => {
        const isEmpty = devices.length === 0
        // A browser that cannot choose its output says nothing about it
        if (isEmpty && kind === 'audiooutput') return null
        const title = t(TITLE_KEY[kind])
        return [
          <ListSubheader key={kind} component="div" role="presentation">
            {title}
          </ListSubheader>,
          ...devices.map((device, rank) => (
            <MenuRadio
              key={`${kind}-${device.id}`}
              // Without the permission a device has no name
              label={device.label || `${title} ${String(rank + 1)}`}
              isChecked={device.id === activeId}
              data-testid={`call-device-${kind}`}
              onClick={() => {
                onPick(kind, device.id)
              }}
            />
          )),
          isEmpty ? (
            <MenuItem
              key={`${kind}-none`}
              disabled
              data-testid="call-no-device"
            >
              {t('call.noDevice')}
            </MenuItem>
          ) : null
        ]
      })}
      {background ? (
        <>
          <Divider component="div" role="separator" />
          <CallBackgroundChoices {...background} idPrefix="call-background" />
        </>
      ) : null}
    </>
  )
}
