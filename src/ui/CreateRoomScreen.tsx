import { useMutation, useQueries, useQuery } from '@tanstack/react-query'
import { Fragment, useEffect, useRef, useState, type ReactElement } from 'react'
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams
} from 'react-router'

import {
  Dash,
  Globe,
  Hand,
  Icon,
  Lock,
  Previous,
  Key
} from '@linagora/twake-icons'
import {
  Alert,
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
import { MAX_NAME_LENGTH } from '@/domain/text'
import { ChatShell } from '@/ds/ChatShell/ChatShell'
import { FormColumn } from '@/ds/FormColumn/FormColumn'
import { IconAction } from '@/ds/IconAction/IconAction'
import { MainColumn } from '@/ds/MainColumn/MainColumn'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { PicturePicker } from '@/ds/PicturePicker/PicturePicker'
import { PillButton } from '@/ds/PillButton/PillButton'
import { Stack } from '@/ds/Stack/Stack'
import { ToggleRow } from '@/ds/ToggleRow/ToggleRow'
import { Space } from '@/ds/icons'

import { FramedShell } from './AppFrame'
import { CreateGroupPeople, type PickedPeople } from './CreateGroupPeople'
import { PeopleSelect } from './PeopleSelect'
import { RoomList } from './RoomList'
import { SecurityBanner } from './SecurityBanner'
import { useChatApp } from './chatAppContext'
import { asCreateKind, createBase, type CreateKind } from './createPath'
import { describeError } from './describeError'
import { lengthHint } from './lengthHint'
import { permissionsQuery, roomListQuery } from './queries'
import { showToast } from './toasts'
import { useContactChoices } from './useContactChoices'
import { useI18n } from './useI18n'

const NO_PARENT = ''

const PAGE_ACCESSES: readonly PageAccess[] = ['open', 'invite', 'approval']

const ACCESS_ICONS = {
  open: Globe,
  invite: Lock,
  approval: Hand
} as const satisfies Record<PageAccess, unknown>

interface PickedPerson {
  userId: string
  name: string
}

/** The one person of a direct chat, among the contacts (shared picker). */
function DirectPerson({
  person,
  onPick
}: {
  person: PickedPerson | null
  onPick: (person: PickedPerson | null) => void
}): ReactElement {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const choices = useContactChoices(query)
  return (
    <Stack data-testid="create-person">
      <PeopleSelect
        isSingle
        allowTypedId
        people={choices}
        query={query}
        onQueryChange={setQuery}
        picked={
          new Map(
            person
              ? [[person.userId, { name: person.name, avatarUrl: null }]]
              : []
          )
        }
        onChange={next => {
          const [first] = [...next]
          onPick(first ? { userId: first[0], name: first[1].name } : null)
        }}
        idPrefix="create-person"
        placeholder={t('create.person')}
      />
    </Stack>
  )
}

export function CreateRoomView({
  kind,
  parentId = null
}: {
  kind: CreateKind
  /** The space the room is made in when the link does not say (`?create=`) */
  parentId?: string | null
}): ReactElement {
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
  const [parent, setParent] = useState(
    searchParams.get('parent') ?? parentId ?? NO_PARENT
  )
  const [person, setPerson] = useState<PickedPerson | null>(null)
  // A Broadcast (D90): who follows it, its address, whether followers react
  const [access, setAccess] = useState<PageAccess>('open')
  const [typedSlug, setTypedSlug] = useState<string | null>(null)
  const slug = typedSlug ?? suggestSlug(name)
  const [allowsReactions, setAllowsReactions] = useState(true)
  const isPage = kind === 'page'
  const [problem, setProblem] = useState<string | null>(null)
  // Said under the name, never in the bubble of the browser (noValidate)
  const [isNameMissing, setIsNameMissing] = useState(false)
  const nameInput = useRef<HTMLInputElement>(null)
  // A new group: its people first, then its details (D187). Where the link
  // already says what it is for (a space, a name typed), only the details
  const [picked, setPicked] = useState<PickedPeople>(new Map())
  const [hasPeopleStep] = useState(
    kind === 'group' &&
      searchParams.get('parent') === null &&
      parentId === null &&
      searchParams.get('name') === null
  )
  const [step, setStep] = useState<'people' | 'details'>(
    hasPeopleStep ? 'people' : 'details'
  )
  // Encrypted or public, never both: a public room is in the clear
  const [isEncrypted, setIsEncrypted] = useState(false)
  const [picture, setPicture] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  useEffect(() => {
    if (!picture) {
      setPreview(null)
      return undefined
    }
    const url = URL.createObjectURL(picture)
    setPreview(url)
    return () => {
      URL.revokeObjectURL(url)
    }
  }, [picture])
  const prefix = isEmbedded(useLocation().pathname) ? '/embed' : ''

  const location = useLocation()
  // Back where the user was; to the list when the page opened here
  const goBack = (): void => {
    if (searchParams.has('create')) {
      // Made from the room route (`?create=`): back to the room itself
      void navigate(location.pathname, { replace: true })
    } else if (location.key === 'default') {
      void navigate(createBase(location.pathname) || prefix || '/')
    } else void navigate(-1)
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
      // Read before the room exists: a failure here makes no half-made room
      const upload = picture
        ? {
            name: picture.name,
            mimeType: picture.type,
            data: new Uint8Array(await picture.arrayBuffer())
          }
        : null
      const roomKind: NewRoomKind =
        kind === 'group' ? 'discussion' : kind === 'feed' ? 'broadcast' : kind
      const result = await app.rooms.createRoom(
        {
          name,
          topic,
          kind: roomKind,
          parentSpaceId: parent === NO_PARENT || isPage ? null : parent,
          isPublic: isPublic && !isPage,
          ...(kind === 'group' && isEncrypted && !isPublic
            ? { isEncrypted: true }
            : {}),
          ...(isPage ? { page: { access, allowsReactions, slug } } : {})
        },
        'pointer'
      )
      if (result.ok) {
        // The room opens now; its picture and people follow behind it, and a
        // failure is told by the App, this page being gone by then
        void app.rooms
          .finishNewRoom(
            result.roomId,
            {
              userIds: [...picked.keys()],
              ...(upload ? { picture: upload } : {})
            },
            'pointer'
          )
          .then(({ isPictureFailed, failedPeople }) => {
            // Said after the page closed: an error toast, until closed
            if (isPictureFailed)
              showToast({
                message: t('create.pictureFailed', { name }),
                isError: true
              })
            else if (failedPeople > 0)
              showToast({
                message: t('create.peopleFailed', { name }),
                isError: true
              })
            return undefined
          })
          .catch(() => {
            showToast({
              message: t('create.peopleFailed', { name }),
              isError: true
            })
          })
      }
      return result
    },
    onMutate: () => {
      setProblem(null)
      setIsNameMissing(false)
    },
    onSuccess: result => {
      if (!result) return
      if (result.ok) {
        // The new room replaces this page in the history; from `?create=` the
        // frame keeps its one room (D144), so it goes back to it
        void navigate(
          searchParams.has('create')
            ? location.pathname
            : `${prefix}/rooms/${encodeURIComponent(result.roomId)}`,
          { replace: true }
        )
      } else if (result.error === 'empty_name') {
        setIsNameMissing(true)
        nameInput.current?.focus()
      } else setProblem(describe(result.error))
    },
    onError: () => {
      setProblem(describe('unknown'))
    }
  })

  const Column = kind === 'direct' ? Fragment : FormColumn
  return (
    <Stack grow data-testid="create-room-view">
      {kind === 'group' && step === 'people' ? null : (
        <PaneHeader
          level={1}
          focusKey={`${kind}-${step}`}
          title={
            kind === 'group'
              ? t(step === 'people' ? 'create.addPeople' : 'create.groupTitle')
              : t(`create.new.${kind}`)
          }
          navigation={
            <IconAction
              label={t('common.cancel')}
              data-testid="create-cancel"
              onClick={
                hasPeopleStep && step === 'details'
                  ? () => {
                      setStep('people')
                    }
                  : goBack
              }
            >
              <Icon icon={Previous} />
            </IconAction>
          }
        />
      )}
      {kind === 'group' && step === 'people' ? (
        <CreateGroupPeople
          back={
            <IconAction
              label={t('common.cancel')}
              data-testid="create-cancel"
              onClick={goBack}
            >
              <Icon icon={Previous} />
            </IconAction>
          }
          picked={picked}
          onChange={setPicked}
          onCancel={goBack}
          onNext={() => {
            setStep('details')
          }}
        />
      ) : (
        <Stack
          grow
          component="form"
          noValidate
          onSubmit={event => {
            event.preventDefault()
            create.mutate()
          }}
        >
          <Stack grow scroll>
            {/* The fields in a column of 680 px; the people of a direct
                message are a list, the whole width (D361) */}
            <Column>
              <Stack gap={2} padding={2}>
                {kind === 'direct' ? (
                  <DirectPerson person={person} onPick={setPerson} />
                ) : (
                  <>
                    <Stack align="center">
                      <PicturePicker
                        label={t('settings.avatar')}
                        preview={preview}
                        data-testid="create-avatar"
                        onPick={setPicture}
                      />
                    </Stack>
                    <TextField
                      label={t(
                        kind === 'group' ? 'create.groupName' : 'create.name'
                      )}
                      value={name}
                      required
                      error={isNameMissing}
                      helperText={
                        isNameMissing
                          ? t('create.nameRequired')
                          : lengthHint(name, MAX_NAME_LENGTH)
                      }
                      inputRef={nameInput}
                      slotProps={{
                        htmlInput: {
                          maxLength: MAX_NAME_LENGTH,
                          'data-testid': 'create-name'
                        }
                      }}
                      onChange={event => {
                        setName(event.target.value)
                      }}
                    />
                    {isPage ? null : (
                      <>
                        {kind === 'group' ? (
                          <ToggleRow
                            label={t('create.encrypted')}
                            help={t('info.encryptedHelp')}
                            icon={<Icon icon={Key} size={20} />}
                            checked={isEncrypted}
                            disabled={isPublic}
                            data-testid="create-encrypted"
                            onChange={setIsEncrypted}
                          />
                        ) : null}
                        <ToggleRow
                          label={t(
                            kind === 'group'
                              ? 'create.publicGroup'
                              : 'create.publicShort'
                          )}
                          help={t(
                            kind === 'group'
                              ? 'create.publicGroupHelp'
                              : 'create.public'
                          )}
                          icon={<Icon icon={Globe} size={20} />}
                          checked={isPublic}
                          disabled={isEncrypted}
                          data-testid="create-public"
                          onChange={setIsPublic}
                        />
                      </>
                    )}
                    <TextField
                      label={t('create.topic')}
                      value={topic}
                      data-testid="create-topic"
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
                            htmlInput: { 'data-testid': 'create-page-access' },
                            select: {
                              SelectDisplayProps: {
                                'data-testid': 'create-page-access-select'
                              } as object
                            }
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
                              htmlInput: {
                                'data-testid': 'create-page-address'
                              }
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
                        <TextField
                          select
                          label={t('create.inSpace')}
                          value={parent}
                          slotProps={{
                            htmlInput: { 'data-testid': 'create-parent' },
                            select: {
                              SelectDisplayProps: {
                                'data-testid': 'create-parent-select'
                              } as object
                            }
                          }}
                          onChange={event => {
                            setParent(event.target.value)
                          }}
                        >
                          <MenuItem
                            value={NO_PARENT}
                            data-testid="create-parent-none"
                          >
                            <ListItemIcon>
                              <Icon icon={Dash} />
                            </ListItemIcon>
                            {t('create.noSpace')}
                          </MenuItem>
                          {spaces.map(entry => (
                            <MenuItem
                              key={entry.room.id}
                              value={entry.room.id}
                              data-testid="create-parent-space"
                            >
                              <ListItemIcon>
                                <Icon icon={Space} />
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
              </Stack>
            </Column>
          </Stack>
          <FormColumn>
            <PillButton
              type="submit"
              loading={create.isPending}
              disabled={kind === 'direct' && person === null}
              data-testid="create-submit"
              cancel={{
                children: t('common.cancel'),
                'data-testid': 'create-cancel-button',
                // The back arrow of the header: one step back, or out
                onClick:
                  hasPeopleStep && step === 'details'
                    ? () => {
                        setStep('people')
                      }
                    : goBack
              }}
            >
              {t('create.submit')}
            </PillButton>
          </FormColumn>
        </Stack>
      )}
    </Stack>
  )
}

/**
 * A new conversation, in the main view beside the room list (D326): never a
 * dialog over the screen (D75). Inside Twake Space, which has no room list,
 * alone.
 */
export function CreateRoomScreen({
  labels,
  kind: fixedKind,
  parentId
}: {
  labels: { start: string; main: string; end: string }
  /** Set by the room route (`?create=`), else the one of the path. */
  kind?: string
  parentId?: string
}): ReactElement {
  const { kind = fixedKind ?? 'group' } = useParams()
  const isInEmbed = isEmbedded(useLocation().pathname)
  const shown = asCreateKind(kind)
  const view = (
    <CreateRoomView key={shown} kind={shown} parentId={parentId ?? null} />
  )
  return isInEmbed ? (
    <ChatShell labels={labels} narrowPane="main" main={view} />
  ) : (
    <FramedShell
      labels={labels}
      narrowPane="main"
      banner={<SecurityBanner />}
      start={<RoomList />}
      main={<MainColumn>{view}</MainColumn>}
    />
  )
}
