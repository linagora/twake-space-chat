import { useQueries, useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Typography } from '@linagora/twake-mui'

import { type CallView } from '@/application/useCases/calls'
import { type CallError } from '@/domain/call'
import { Stack } from '@/ds/Stack/Stack'

import { PersonAvatar } from './PersonAvatar'
import { joinChoice, useCallUpdates } from './calls/useCall'
import { useCallWindowAtClick, useJoinCall } from './calls/useJoinCall'
import { useChatApp } from './chatAppContext'
import { callQuery, membersQuery } from './queries'
import { useI18n } from './useI18n'

/** Who is in the call of each voice room of the list (D61), by room. */
export function useVoiceCalls(
  roomIds: readonly string[]
): ReadonlyMap<string, CallView> {
  const { app, accountKey } = useChatApp()
  const controls = app.calls.callControls
  useCallUpdates(controls)
  // The key of `useCall`: one fetch, invalidated when someone joins or leaves
  const results = useQueries({
    queries: roomIds.map(roomId => callQuery(app, accountKey, roomId))
  })
  return new Map(
    roomIds.flatMap((roomId, index) => {
      const data = results[index]?.data
      return data ? [[roomId, data] as const] : []
    })
  )
}

/**
 * One press on the row of a voice room joins its call (audio first: the
 * camera stays off, `join` opens the chosen microphone) or
 * leaves it. Nobody is rung: the call is always open (the use case knows the room).
 * The press that joins asks for the window of the call when the user chose
 * so (`useCallWindowAtClick`).
 */
export function useToggleVoiceRoom(): {
  toggle: (roomId: string, isJoined: boolean) => void
  error: CallError | null
} {
  const { app } = useChatApp()
  const join = useJoinCall()
  const openCallWindow = useCallWindowAtClick()
  const navigate = useNavigate()
  const [error, setError] = useState<CallError | null>(null)
  const toggle = (roomId: string, isJoined: boolean): void => {
    const controls = app.calls.callControls
    // Without calls (D855) the row opens the room like any other
    if (!controls) {
      void navigate(`/rooms/${encodeURIComponent(roomId)}`)
      return
    }
    app.tracking.trackUiAction({
      name: 'voice_room_toggled',
      roomId,
      isJoining: !isJoined,
      input: 'pointer'
    })
    setError(null)
    if (isJoined) {
      void controls.leave('pointer')
      return
    }
    // Within the press, before any wait: the browser opens it only then
    openCallWindow()
    // The call shows in the room: the user lands in it
    void navigate(`/rooms/${encodeURIComponent(roomId)}`)
    void (async (): Promise<void> => {
      const result = await join(roomId, joinChoice(), false, 'pointer')
      if (result?.ok === false) setError(result.error)
    })()
  }
  return { toggle, error }
}

/** The people in the call of a voice room, under its name in the list. */
export function VoiceParticipants({
  roomId,
  userIds
}: {
  roomId: string
  userIds: readonly string[]
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: members = [] } = useQuery(membersQuery(app, accountKey, roomId))
  const people = [...new Set(userIds)].map(userId => {
    const member = members.find(candidate => candidate.userId === userId)
    return {
      userId,
      name: member?.name ?? userId,
      avatarUrl: member?.avatarUrl
    }
  })
  return (
    <Stack
      direction="row"
      align="center"
      gap={0.5}
      data-testid="voice-participants"
    >
      {people.map(person => (
        <PersonAvatar
          key={person.userId}
          name={person.name}
          mxcUrl={person.avatarUrl ?? null}
          size={20}
        />
      ))}
      <Typography variant="caption" color="text.secondary" noWrap>
        {people.length === 0
          ? t('voiceRoom.empty')
          : t('voiceRoom.inside', {
              names: people.map(person => person.name).join(', ')
            })}
      </Typography>
    </Stack>
  )
}
