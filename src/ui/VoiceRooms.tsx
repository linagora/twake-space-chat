import { useQueries, useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Typography } from '@linagora/twake-mui'

import { type CallView } from '@/application/useCases/calls'
import { type CallError } from '@/domain/call'
import { Stack } from '@/ds/Stack/Stack'

import { joinChoice, useCallUpdates } from './Calls'
import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/** Who is in the call of each voice room of the list (D61), by room. */
export function useVoiceCalls(
  roomIds: readonly string[]
): ReadonlyMap<string, CallView> {
  const { app, accountKey } = useChatApp()
  const controls = app.callControls
  useCallUpdates(controls)
  // The key of `useCall`: one fetch, invalidated when someone joins or leaves
  const results = useQueries({
    queries: roomIds.map(roomId => ({
      queryKey: ['call', accountKey, 'room', roomId],
      enabled: controls !== null,
      queryFn: (): Promise<CallView> | CallView =>
        controls?.fetchCall(roomId) ?? {
          members: [],
          peopleCount: 0,
          isJoined: false
        }
    }))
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
 * camera stays off, the microphone is asked for once the call shows) or
 * leaves it. Nobody is rung: the call is always open (the use case knows the room).
 */
export function useToggleVoiceRoom(): {
  toggle: (roomId: string, isJoined: boolean) => void
  error: CallError | null
} {
  const { app } = useChatApp()
  const navigate = useNavigate()
  const [error, setError] = useState<CallError | null>(null)
  const toggle = (roomId: string, isJoined: boolean): void => {
    const controls = app.callControls
    if (!controls) return
    app.trackUiAction({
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
    // The call shows in the room: the user lands in it
    void navigate(`/rooms/${encodeURIComponent(roomId)}`)
    void (async (): Promise<void> => {
      const result = await controls.join(
        roomId,
        joinChoice(false),
        false,
        'pointer'
      )
      if (!result.ok) setError(result.error)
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
  const { data: members = [] } = useQuery({
    // Read again when someone new is in: a member may have joined since
    queryKey: ['call', accountKey, 'names', roomId, ...new Set(userIds)],
    queryFn: () => app.fetchRoomMembers(roomId)
  })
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
      <Typography variant="body2" color="text.secondary" noWrap>
        {people.length === 0
          ? t('voiceRoom.empty')
          : t('voiceRoom.inside', {
              names: people.map(person => person.name).join(', ')
            })}
      </Typography>
    </Stack>
  )
}
