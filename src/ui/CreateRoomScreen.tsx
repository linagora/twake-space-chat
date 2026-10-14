import { useMutation, useQueries, useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams
} from 'react-router'

import {
  Dash,
  Folder,
  Globe,
  Hand,
  Icon,
  Lock,
  Previous
} from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Checkbox,
  FormControlLabel,
  ListItemIcon,
  MenuItem,
  TextField
} from '@linagora/twake-mui'

import { isEmbedded } from '@/app/embedSignIn'
import {
  suggestSlug,
  type NewRoomKind,
  type PageAccess
} from '@/domain/roomManagement'
import { ChatShell } from '@/ds/ChatShell/ChatShell'
import { DetailPage } from '@/ds/DetailPage/DetailPage'
import { FlatFields } from '@/ds/FlatDialog/FlatDialog'
import { IconAction } from '@/ds/IconAction/IconAction'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { Stack } from '@/ds/Stack/Stack'

import { FramedShell } from './AppFrame'
import { PeoplePicker, type PickedPerson } from './PeoplePicker'
import { RoomList } from './RoomList'
import { SecurityBanner } from './SecurityBanner'
import { useChatApp } from './chatAppContext'
import { CREATE_KINDS, type CreateKind } from './createPath'
import { describeError } from './describeError'
import { permissionsQuery, roomListQuery } from './queries'
import { useI18n } from './useI18n'

const NO_PARENT = ''

const PAGE_ACCESSES: readonly PageAccess[] = ['open', 'invite', 'approval']

const ACCESS_ICONS = {
  open: Globe,
  invite: Lock,
  approval: Hand
} as const satisfies Record<PageAccess, unknown>

function CreateRoomView({ kind }: { kind: CreateKind }): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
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
  const [name, setName] = useState(searchParams.get('name') ?? '')
  const [topic, setTopic] = useState('')
  // Never public unless the user asks (D42)
  const [isPublic, setIsPublic] = useState(false)
  const [parent, setParent] = useState(searchParams.get('parent') ?? NO_PARENT)
  const [person, setPerson] = useState<PickedPerson | null>(null)
  // A Broadcast (D90): who follows it, its address, whether followers react
  const [access, setAccess] = useState<PageAccess>('open')
  const [typedSlug, setTypedSlug] = useState<string | null>(null)
  const slug = typedSlug ?? suggestSlug(name)
  const [allowsReactions, setAllowsReactions] = useState(true)
  const isPage = kind === 'page'
  const [problem, setProblem] = useState<string | null>(null)
  const prefix = isEmbedded(useLocation().pathname) ? '/embed' : ''

  const location = useLocation()
  // Back where the user was; to the list when the page opened here
  const goBack = (): void => {
    if (location.key === 'default') void navigate(prefix || '/')
    else void navigate(-1)
  }
  const describe = (error: string): string =>
    error === 'empty_name'
      ? t('create.nameRequired')
      : error === 'invalid_address'
        ? t('create.page.invalidAddress')
        : error === 'address_taken'
          ? t('create.page.addressTaken')
          : error === 'forbidden'
            ? t('create.forbidden')
            : t('create.failed', { reason: describeError(t, error) })

  const create = useMutation({
    mutationFn: async () => {
      // A direct conversation starts on « Create », not on picking the person
      if (kind === 'direct') {
        return person
          ? app.rooms.startDirectChat(person.userId, 'pointer')
          : null
      }
      const roomKind: NewRoomKind =
        kind === 'group' ? 'discussion' : kind === 'feed' ? 'broadcast' : kind
      return app.rooms.createRoom(
        {
          name,
          topic,
          kind: roomKind,
          parentSpaceId: parent === NO_PARENT || isPage ? null : parent,
          isPublic: isPublic && !isPage,
          ...(isPage ? { page: { access, allowsReactions, slug } } : {})
        },
        'pointer'
      )
    },
    onMutate: () => {
      setProblem(null)
    },
    onSuccess: result => {
      if (!result) return
      if (result.ok) {
        // The new room replaces this page in the history
        void navigate(`${prefix}/rooms/${encodeURIComponent(result.roomId)}`, {
          replace: true
        })
      } else setProblem(describe(result.error))
    }
  })

  return (
    <DetailPage
      data-testid="create-room-view"
      header={
        <PaneHeader
          level={1}
          focusKey={kind}
          title={t(`create.new.${kind}`)}
          navigation={
            <IconAction
              label={t('common.cancel')}
              data-testid="create-cancel"
              onClick={goBack}
            >
              <Icon icon={Previous} />
            </IconAction>
          }
        />
      }
    >
      <FlatFields>
        <form
          onSubmit={event => {
            event.preventDefault()
            create.mutate()
          }}
        >
          <Stack gap={2} padding={3}>
            {kind === 'direct' ? (
              <PeoplePicker
                label={t('create.person')}
                data-testid="create-person"
                selected={person}
                onPick={setPerson}
              />
            ) : (
              <>
                <TextField
                  label={t('create.name')}
                  value={name}
                  required
                  slotProps={{ htmlInput: { 'data-testid': 'create-name' } }}
                  onChange={event => {
                    setName(event.target.value)
                  }}
                />
                <TextField
                  label={t('create.topic')}
                  value={topic}
                  multiline
                  onChange={event => {
                    setTopic(event.target.value)
                  }}
                />
                {isPage ? (
                  <>
                    <TextField
                      select
                      label={t('create.page.access')}
                      value={access}
                      slotProps={{
                        htmlInput: { 'data-testid': 'create-page-access' }
                      }}
                      onChange={event => {
                        setAccess(event.target.value as PageAccess)
                        // The error of the last try may be about the address,
                        // a field this choice removes
                        setProblem(null)
                      }}
                    >
                      {PAGE_ACCESSES.map(each => (
                        <MenuItem
                          key={each}
                          value={each}
                          data-testid={`page-access-${each}`}
                        >
                          <ListItemIcon>
                            <Icon icon={ACCESS_ICONS[each]} />
                          </ListItemIcon>
                          {t(`create.page.${each}`)}
                        </MenuItem>
                      ))}
                    </TextField>
                    {access === 'open' ? (
                      <TextField
                        label={t('create.page.address')}
                        value={slug}
                        required
                        helperText={t('create.page.addressHelp')}
                        slotProps={{
                          htmlInput: { 'data-testid': 'create-page-address' }
                        }}
                        onChange={event => {
                          setTypedSlug(event.target.value.toLowerCase())
                        }}
                      />
                    ) : null}
                    <FormControlLabel
                      control={
                        <Checkbox
                          checked={allowsReactions}
                          slotProps={{
                            input: {
                              'data-testid': 'create-page-reactions'
                            } as object
                          }}
                          onChange={event => {
                            setAllowsReactions(event.target.checked)
                          }}
                        />
                      }
                      label={t('create.page.reactions')}
                    />
                  </>
                ) : (
                  <>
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
                      select
                      label={t('create.inSpace')}
                      value={parent}
                      slotProps={{
                        htmlInput: { 'data-testid': 'create-parent' }
                      }}
                      onChange={event => {
                        setParent(event.target.value)
                      }}
                    >
                      <MenuItem value={NO_PARENT}>
                        <ListItemIcon>
                          <Icon icon={Dash} />
                        </ListItemIcon>
                        {t('create.noSpace')}
                      </MenuItem>
                      {spaces.map(entry => (
                        <MenuItem key={entry.room.id} value={entry.room.id}>
                          <ListItemIcon>
                            <Icon icon={Folder} />
                          </ListItemIcon>
                          {entry.room.name}
                        </MenuItem>
                      ))}
                    </TextField>
                  </>
                )}
              </>
            )}
            {problem ? (
              <Alert severity="error" role="alert">
                {problem}
              </Alert>
            ) : null}
            <Stack direction="row" gap={1} justify="end">
              <Button onClick={goBack}>{t('common.cancel')}</Button>
              <Button
                type="submit"
                variant="contained"
                disabled={
                  create.isPending || (kind === 'direct' && person === null)
                }
                data-testid="create-submit"
              >
                {t('create.submit')}
              </Button>
            </Stack>
          </Stack>
        </form>
      </FlatFields>
    </DetailPage>
  )
}

/**
 * A new conversation, in the detail pane beside the room list (as the
 * Flutter Twake Chat): never a dialog over the screen (D75).
 */
export function CreateRoomScreen({
  labels
}: {
  labels: { start: string; main: string; end: string }
}): ReactElement {
  const { kind = 'group' } = useParams()
  const isInEmbed = isEmbedded(useLocation().pathname)
  const shown = CREATE_KINDS.find(each => each === kind) ?? 'group'
  const view = <CreateRoomView key={shown} kind={shown} />
  return isInEmbed ? (
    <ChatShell labels={labels} narrowPane="main" main={view} />
  ) : (
    <FramedShell
      labels={labels}
      narrowPane="main"
      banner={<SecurityBanner />}
      start={<RoomList />}
      main={view}
    />
  )
}
