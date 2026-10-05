import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Button, List, ListItem, ListItemText } from '@linagora/twake-mui'

import { SectionTitle } from '@/ds/SectionTitle/SectionTitle'
import { Stack } from '@/ds/Stack/Stack'

import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/** The invitations the user has not answered, above the room list. */
export function InvitesSection(): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const { data: invites = [] } = useQuery({
    queryKey: ['invites', accountKey],
    queryFn: () => app.fetchInvites()
  })
  if (invites.length === 0) return null

  return (
    <>
      <SectionTitle>{t('invites.title')}</SectionTitle>
      <List dense data-testid="invites">
        {invites.map(invite => (
          <ListItem key={invite.roomId} data-testid="invite">
            <Stack gap={0.5} grow>
              <Stack direction="row" align="center" gap={1}>
                <PersonAvatar name={invite.name} mxcUrl={null} size={24} />
                <ListItemText
                  primary={invite.name}
                  secondary={
                    invite.inviterName
                      ? t('invites.from', { name: invite.inviterName })
                      : null
                  }
                  slotProps={{ primary: { variant: 'body2', noWrap: true } }}
                />
              </Stack>
              <Stack direction="row" gap={1}>
                <Button
                  size="small"
                  variant="contained"
                  data-testid="invite-accept"
                  onClick={() => {
                    void app
                      .answerInvite(invite.roomId, true, 'pointer')
                      .then(result => {
                        if (result.ok) {
                          void navigate(
                            `/rooms/${encodeURIComponent(invite.roomId)}`
                          )
                        }
                        return result
                      })
                  }}
                >
                  {t('invites.accept')}
                </Button>
                <Button
                  size="small"
                  data-testid="invite-decline"
                  onClick={() => {
                    void app.answerInvite(invite.roomId, false, 'pointer')
                  }}
                >
                  {t('invites.decline')}
                </Button>
              </Stack>
            </Stack>
          </ListItem>
        ))}
      </List>
    </>
  )
}
