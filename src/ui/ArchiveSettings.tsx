import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Icon, Trash } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  List,
  ListItem,
  ListItemText,
  Typography
} from '@linagora/twake-mui'

import { type ArchivedRoom } from '@/domain/roomArchive'
import { useDense } from '@/ds/Density/Density'
import { IconAction } from '@/ds/IconAction/IconAction'
import { SettingHelper } from '@/ds/SettingsSection/SettingsSection'
import { Stack } from '@/ds/Stack/Stack'

import { ConfirmDialog } from './ConfirmDialog'
import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

/**
 * The rooms the user left (D76): rejoin one, or forget it. The homeserver
 * does not list them, the app keeps the list in the account data.
 */
export function ArchiveSettings(): ReactElement {
  const { t } = useI18n()
  const isDense = useDense()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const queryKey = chatKeys.archive(accountKey)
  const listRef = useRef<HTMLUListElement>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [forgetting, setForgetting] = useState<Pick<
    ArchivedRoom,
    'roomId' | 'name'
  > | null>(null)
  const { data: rooms = [] } = useQuery({
    queryKey,
    queryFn: () => app.rooms.fetchArchive()
  })
  // One action at a time: the state of a mutation lags behind a double click
  const busy = useRef(false)
  const once = (run: () => Promise<unknown>): void => {
    if (busy.current) return
    busy.current = true
    const release = (): void => {
      busy.current = false
    }
    void run().then(release, release)
  }
  const refresh = (): Promise<void> =>
    queryClient.invalidateQueries({ queryKey })

  const rejoin = useMutation({
    mutationFn: async (roomId: string) => {
      const result = await app.rooms.joinRoom(roomId, 'pointer')
      if (result.ok) {
        setProblem(null)
        await refresh()
        void navigate(`/rooms/${encodeURIComponent(roomId)}`)
      } else {
        // Closed to the public: only a new invitation lets the user back in
        setProblem(
          result.error === 'forbidden' || result.error === 'not_found'
            ? t('archive.needInvitation')
            : describeError(t, result.error)
        )
      }
    }
  })
  const forget = useMutation({
    mutationFn: async (roomId: string) => {
      const result = await app.rooms.forgetRoom(roomId, 'pointer')
      setProblem(result.ok ? null : describeError(t, result.error))
      await refresh()
      // The row that held the focus is gone
      listRef.current?.focus()
    }
  })

  return (
    <>
      <SettingHelper>{t('archive.help')}</SettingHelper>
      {problem ? (
        <Alert severity="error" role="alert">
          {problem}
        </Alert>
      ) : null}
      <List
        dense={isDense}
        ref={listRef}
        tabIndex={-1}
        data-testid="archive-list"
      >
        {rooms.length === 0 ? (
          <Typography color="text.secondary" component="li">
            {t('archive.empty')}
          </Typography>
        ) : null}
        {rooms.map(({ roomId, name, avatarUrl }) => (
          <ListItem
            key={roomId}
            data-testid="archived-room"
            divider
            secondaryAction={
              <Stack direction="row" gap={1} align="center">
                <Button
                  variant="outlined"
                  size="small"
                  data-testid="archive-rejoin"
                  onClick={() => {
                    once(() => rejoin.mutateAsync(roomId))
                  }}
                >
                  {t('archive.rejoin')}
                </Button>
                <IconAction
                  label={t('archive.forget')}
                  color="error"
                  data-testid="archive-forget"
                  onClick={() => {
                    setForgetting({ roomId, name })
                  }}
                >
                  <Icon icon={Trash} />
                </IconAction>
              </Stack>
            }
          >
            {/* Taller than the buttons beside it, so two rows never touch */}
            <Stack direction="row" align="center" gap={1.5} paddingY={1.5}>
              {/* Its picture when it was left, its initials before */}
              <PersonAvatar
                name={name || roomId}
                mxcUrl={avatarUrl ?? null}
                size={32}
              />
              <ListItemText
                primary={name || roomId}
                slotProps={{ primary: { noWrap: true, title: name || roomId } }}
              />
            </Stack>
          </ListItem>
        ))}
      </List>
      <ConfirmDialog
        open={forgetting !== null}
        title={t('archive.forgetTitle', {
          name: forgetting ? forgetting.name || forgetting.roomId : ''
        })}
        text={t('archive.forgetText')}
        confirmLabel={t('archive.forget')}
        onClose={() => {
          setForgetting(null)
        }}
        onConfirm={() => {
          if (forgetting) once(() => forget.mutateAsync(forgetting.roomId))
        }}
      />
    </>
  )
}
