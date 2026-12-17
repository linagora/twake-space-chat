import { useQuery, type UseQueryOptions } from '@tanstack/react-query'
import { useState } from 'react'

import { type ChatApp } from '@/app/createChatApp'
import { type CallDeviceKind, type CallDevices } from '@/domain/call'

import { useChatApp } from '../chatAppContext'
import { chatKeys } from '../queries'

const DEVICE_KINDS: readonly CallDeviceKind[] = [
  'audioinput',
  'videoinput',
  'audiooutput'
]
const NONE: CallDevices = { devices: [], activeId: null }

const devicesQuery = (
  app: ChatApp
): UseQueryOptions<Record<CallDeviceKind, CallDevices>> => ({
  queryKey: chatKeys.preCallDevices(),
  gcTime: 0,
  networkMode: 'always',
  queryFn: async () => {
    const entries = await Promise.all(
      DEVICE_KINDS.map(
        async kind =>
          [
            kind,
            (await app.calls.callControls?.media
              .fetchDevices(kind)
              .catch(() => NONE)) ?? NONE
          ] as const
      )
    )
    return Object.fromEntries(entries) as Record<CallDeviceKind, CallDevices>
  }
})

export function usePreCallDevices(): {
  lists: Partial<Record<CallDeviceKind, CallDevices>>
  isListed: boolean
  selected: (kind: CallDeviceKind) => string | undefined
  choose: (kind: CallDeviceKind, id: string) => void
  changes: () => [CallDeviceKind, string][]
} {
  const { app } = useChatApp()
  const [chosen, setChosen] = useState<Partial<Record<CallDeviceKind, string>>>(
    {}
  )
  const { data } = useQuery(devicesQuery(app))
  const lists: Partial<Record<CallDeviceKind, CallDevices>> = data ?? {}
  const selected = (kind: CallDeviceKind): string | undefined =>
    chosen[kind] ?? lists[kind]?.activeId ?? undefined
  return {
    lists,
    isListed: data !== undefined,
    selected,
    choose: (kind, id) => {
      setChosen(previous => ({ ...previous, [kind]: id }))
    },
    changes: () =>
      DEVICE_KINDS.flatMap(kind => {
        const id = chosen[kind]
        return id && id !== lists[kind]?.activeId
          ? [[kind, id] as [CallDeviceKind, string]]
          : []
      })
  }
}
