import { useMutation, useQueries, useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import {
  Alert,
  Button,
  Checkbox,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormLabel,
  MenuItem,
  Radio,
  RadioGroup,
  Tab,
  Tabs,
  TextField
} from '@linagora/twake-mui'

import { type NewRoomKind } from '@/domain/roomManagement'
import { FlatDialog } from '@/ds/FlatDialog/FlatDialog'
import { Stack } from '@/ds/Stack/Stack'

import { PeoplePicker, type PickedPerson } from './PeoplePicker'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { permissionsQuery, roomListQuery } from './queries'
import { useI18n } from './useI18n'

type CreateMode = 'direct' | 'channel' | 'space' | 'voice'

const NO_PARENT = ''

/**
 * A direct conversation, a channel or a space, from the room list or from a
 * space (`parentSpaceId` preselected).
 */
export function CreateRoomDialog({
  open,
  onClose,
  initialMode = 'channel',
  parentSpaceId = null,
  initialName = ''
}: {
  open: boolean
  onClose: () => void
  initialMode?: CreateMode
  parentSpaceId?: string | null
  /** What was typed in Spotchat, when no room matched it. */
  initialName?: string
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const { data: rooms = [] } = useQuery(roomListQuery(app, accountKey))
  const allSpaces = rooms.filter(entry => entry.room.isSpace)
  // Only the spaces the user may add a room to (`m.space.child`)
  const permissions = useQueries({
    queries: allSpaces.map(entry =>
      permissionsQuery(app, accountKey, entry.room.id)
    )
  })
  const spaces = allSpaces.filter(
    (_, index) => permissions[index]?.data?.canAddChildren === true
  )
  const [mode, setMode] = useState<CreateMode>(initialMode)
  const [name, setName] = useState(initialName)
  const [topic, setTopic] = useState('')
  const [isBroadcast, setIsBroadcast] = useState(false)
  // Never public unless the user asks (D42)
  const [isPublic, setIsPublic] = useState(false)
  const [parent, setParent] = useState(parentSpaceId ?? NO_PARENT)
  const [person, setPerson] = useState<PickedPerson | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  const done = (roomId: string): void => {
    onClose()
    void navigate(`/rooms/${encodeURIComponent(roomId)}`)
  }
  const describe = (error: string): string =>
    error === 'empty_name'
      ? t('create.nameRequired')
      : error === 'forbidden'
        ? t('create.forbidden')
        : t('create.failed', { reason: describeError(t, error) })

  const create = useMutation({
    mutationFn: async () => {
      // A direct conversation starts on « Create », not on picking the person
      if (mode === 'direct') {
        return person ? app.startDirectChat(person.userId, 'pointer') : null
      }
      const kind: NewRoomKind =
        mode === 'space'
          ? 'space'
          : mode === 'voice'
            ? 'voice'
            : isBroadcast
              ? 'broadcast'
              : 'discussion'
      return app.createRoom(
        {
          name,
          topic,
          kind,
          parentSpaceId: parent === NO_PARENT ? null : parent,
          isPublic
        },
        'pointer'
      )
    },
    onMutate: () => {
      setProblem(null)
    },
    onSuccess: result => {
      if (!result) return
      if (result.ok) done(result.roomId)
      else setProblem(describe(result.error))
    }
  })
  const isBusy = create.isPending

  return (
    <FlatDialog
      open={open}
      onClose={onClose}
      size="medium"
      aria-labelledby="create-room-title"
    >
      <form
        onSubmit={event => {
          event.preventDefault()
          create.mutate()
        }}
      >
        <DialogTitle id="create-room-title">{t('create.title')}</DialogTitle>
        <DialogContent>
          <Stack gap={2}>
            <Tabs
              value={mode}
              onChange={(_event, next: CreateMode) => {
                setMode(next)
                setProblem(null)
              }}
            >
              <Tab value="direct" label={t('create.direct')} />
              <Tab value="channel" label={t('create.channel')} />
              <Tab value="space" label={t('create.space')} />
              <Tab
                value="voice"
                label={t('create.voice')}
                data-testid="create-voice"
              />
            </Tabs>
            {mode === 'direct' ? (
              <PeoplePicker
                label={t('create.person')}
                data-testid="create-person"
                selected={person}
                onPick={setPerson}
              />
            ) : (
              <>
                <TextField
                  size="small"
                  label={t('create.name')}
                  value={name}
                  required
                  slotProps={{ htmlInput: { 'data-testid': 'create-name' } }}
                  onChange={event => {
                    setName(event.target.value)
                  }}
                />
                <TextField
                  size="small"
                  label={t('create.topic')}
                  value={topic}
                  multiline
                  onChange={event => {
                    setTopic(event.target.value)
                  }}
                />
                {mode === 'channel' ? (
                  // A visible legend for the choice (RGAA 11.5)
                  <FormControl component="fieldset">
                    <FormLabel component="legend">
                      {t('create.whoPosts')}
                    </FormLabel>
                    <RadioGroup
                      value={isBroadcast ? 'broadcast' : 'discussion'}
                      onChange={event => {
                        setIsBroadcast(event.target.value === 'broadcast')
                      }}
                    >
                      <FormControlLabel
                        value="discussion"
                        control={<Radio />}
                        label={t('create.discussion')}
                      />
                      <FormControlLabel
                        value="broadcast"
                        control={<Radio />}
                        label={t('create.broadcast')}
                      />
                    </RadioGroup>
                  </FormControl>
                ) : null}
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={isPublic}
                      onChange={event => {
                        setIsPublic(event.target.checked)
                      }}
                    />
                  }
                  label={t('create.public')}
                />
                <TextField
                  size="small"
                  select
                  label={t('create.inSpace')}
                  value={parent}
                  slotProps={{ htmlInput: { 'data-testid': 'create-parent' } }}
                  onChange={event => {
                    setParent(event.target.value)
                  }}
                >
                  <MenuItem value={NO_PARENT}>{t('create.noSpace')}</MenuItem>
                  {spaces.map(entry => (
                    <MenuItem key={entry.room.id} value={entry.room.id}>
                      {entry.room.name}
                    </MenuItem>
                  ))}
                </TextField>
              </>
            )}
            {problem ? (
              <Alert severity="error" role="alert">
                {problem}
              </Alert>
            ) : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            type="submit"
            variant="contained"
            disabled={isBusy || (mode === 'direct' && person === null)}
            data-testid="create-submit"
          >
            {t('create.submit')}
          </Button>
        </DialogActions>
      </form>
    </FlatDialog>
  )
}
