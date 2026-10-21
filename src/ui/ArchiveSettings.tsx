import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Icon, Trash } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  List,
  ListItem,
  ListItemText,
  Stack,
  Typography
} from '@linagora/twake-mui'

import { type ArchivedRoom } from '@/domain/roomArchive'
import { IconAction } from '@/ds/IconAction/IconAction'
import { SettingHelper } from '@/ds/SettingsSection/SettingsSection'

import { ConfirmDialog } from './ConfirmDialog'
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
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const queryKey = chatKeys.archive(accountKey)
  const [problem, setProblem] = useState<string | null>(null)
  const [forgetting, setForgetting] = useState<Pick<
    ArchivedRoom,
    'roomId' | 'name'
  > | null>(null)
  const { data: rooms = [] } = useQuery({
    queryKey,
    queryFn: () => app.rooms.fetchArchive()
  })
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
      <List data-testid="archive-list">
        {rooms.length === 0 ? (
          <Typography color="text.secondary" component="li">
            {t('archive.empty')}
          </Typography>
        ) : null}
        {rooms.map(({ roomId, name }) => (
          <ListItem
            key={roomId}
            data-testid="archived-room"
            divider
            secondaryAction={
              <Stack direction="row" spacing={1}>
                <Button
                  variant="outlined"
                  size="small"
                  data-testid="archive-rejoin"
                  onClick={() => {
                    rejoin.mutate(roomId)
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
            <ListItemText primary={name || roomId} />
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
          if (forgetting) forget.mutate(forgetting.roomId)
        }}
      />
    </>
  )
}
