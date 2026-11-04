import { type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import {
  ListItemIcon,
  ListItemText,
  ListSubheader,
  MenuItem
} from '@linagora/twake-mui'

import { type CallDeviceKind, type CallDevices } from '@/domain/call'
import { Done } from '@/ds/icons'

import { useI18n } from '../useI18n'

const TITLE_KEY = {
  audioinput: 'call.microphone',
  audiooutput: 'call.speaker',
  videoinput: 'call.camera'
} as const

export interface CallDeviceList extends CallDevices {
  kind: CallDeviceKind
}

/** The devices of a control of the call, by kind, the one in use checked. */
export function CallDeviceMenu({
  lists,
  onPick
}: {
  lists: readonly CallDeviceList[]
  onPick: (kind: CallDeviceKind, deviceId: string) => void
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
          ...devices.map((device, rank) => {
            const isCurrent = device.id === activeId
            return (
              <MenuItem
                key={`${kind}-${device.id}`}
                role="menuitemradio"
                aria-checked={isCurrent}
                selected={isCurrent}
                data-testid={`call-device-${kind}`}
                onClick={() => {
                  onPick(kind, device.id)
                }}
              >
                <ListItemIcon>
                  {/* Always there: the names of a list stay aligned */}
                  <Icon
                    icon={Done}
                    style={{ visibility: isCurrent ? 'visible' : 'hidden' }}
                  />
                </ListItemIcon>
                {/* Without the permission a device has no name */}
                <ListItemText
                  primary={device.label || `${title} ${String(rank + 1)}`}
                />
              </MenuItem>
            )
          }),
          isEmpty ? (
            <MenuItem key={`${kind}-none`} disabled>
              {t('call.noDevice')}
            </MenuItem>
          ) : null
        ]
      })}
    </>
  )
}
