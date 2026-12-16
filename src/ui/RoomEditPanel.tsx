import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactElement } from 'react'

import {
  AssignAdmin,
  Exchange,
  Icon,
  Next,
  Pen,
  Previous,
  Key
} from '@linagora/twake-icons'
import { Alert, Button, TextField, Typography } from '@linagora/twake-mui'

import { type RoomInfo } from '@/domain/message'
import {
  hasStaffRole,
  ownershipAction,
  type JoinRuleChoice
} from '@/domain/roomManagement'
import { MAX_NAME_LENGTH } from '@/domain/text'
import { CornerBadge } from '@/ds/CornerBadge/CornerBadge'
import { DetailHero, DetailPage } from '@/ds/DetailPage/DetailPage'
import { GroupLabel } from '@/ds/GroupLabel/GroupLabel'
import { IconAction } from '@/ds/IconAction/IconAction'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { PanelAction, PanelCard, PanelSurface } from '@/ds/PanelCard/PanelCard'
import { Stack } from '@/ds/Stack/Stack'
import { ToggleRow } from '@/ds/ToggleRow/ToggleRow'

import { MoveToSpaceAction } from './MoveToSpaceDialog'
import { PageStyleSettings } from './PageSettings'
import { RoomAccessSettings } from './RoomAccessSettings'
import { useGifsSection } from './RoomGifsSection'
import { RoomOwnershipDialog } from './RoomOwnershipDialog'
import { RoomPermissions } from './RoomPermissions'
import { usePublicPageSection } from './RoomPublicPageSection'
import { useScribeSection } from './RoomScribeSection'
import { RoomSettings } from './RoomSettings'
import { useSuggestionsSection } from './RoomSuggestionsSection'
import { useAddChannelsSection } from './SpaceAddChannelsSection'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { lengthHint } from './lengthHint'
import {
  addressBookQuery,
  membersQuery,
  permissionsQuery,
  refreshAccount,
  roomAccessQuery,
  roomListQuery
} from './queries'
import { useI18n } from './useI18n'
import { useMediaUrl } from './useMediaUrl'

/**
 * « Edit » in the right panel, in place of the info (D104, D236): picture,
 * name and description saved by « Done », the encryption turned on for good
 * (D203), the per-room settings of its owner (suggestions D139, GIFs D146,
 * public page D178, Scribe D215), « Assign roles » and the danger zone. A
 * direct conversation keeps the picture of the other person: it edits their
 * name in the address book, when they are in it (its encryption is a switch
 * of the info, D299).
 */
export function RoomEditPanel({
  info,
  isDirect,
  contact,
  isSpace,
  isEncrypted,
  titleKind,
  isOpenToAll,
  onClose
}: {
  info: RoomInfo
  isDirect: boolean
  /** The other person of a direct conversation, when in the address book */
  contact?: { userId: string; contactId?: string }
  isSpace: boolean
  isEncrypted: boolean
  titleKind: 'contact' | 'space' | 'channel' | 'group'
  isOpenToAll: boolean
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const avatarInput = useRef<HTMLInputElement>(null)
  const queryClient = useQueryClient()
  const [name, setName] = useState(info.name)
  const [isNameMissing, setIsNameMissing] = useState(false)
  const nameInput = useRef<HTMLInputElement>(null)
  const [topic, setTopic] = useState(info.description ?? '')
  const [picture, setPicture] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [encrypt, setEncrypt] = useState(isEncrypted)
  const [isSaving, setIsSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [isAssigning, setIsAssigning] = useState(false)
  const [isOwnershipOpen, setIsOwnershipOpen] = useState(false)
  const current = useMediaUrl(info.avatarUrl, 192)
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, info.roomId)
  )
  const { data: access } = useQuery({
    ...roomAccessQuery(app, accountKey, info.roomId),
    enabled: !isDirect
  })
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const hasPublicPage =
    rooms?.find(entry => entry.room.id === info.roomId)?.room.hasPublicPage ===
    true
  // Chosen here, saved by « Done »; null = as the room is
  const [chosenRule, setChosenRule] = useState<JoinRuleChoice | null>(null)
  const [chosenListed, setChosenListed] = useState<boolean | null>(null)
  const [isListingRefused, setIsListingRefused] = useState(false)
  const canList = !!permissions?.canSetListing && !isListingRefused
  // Owners, Admins and Moderators only, as « Assign roles » lists them
  const { data: members = [] } = useQuery(
    membersQuery(app, accountKey, info.roomId)
  )
  const staffCount = members.filter(
    member => !member.isInvited && hasStaffRole(member)
  ).length
  const suggestionsSection = useSuggestionsSection(info.roomId)
  const gifsSection = useGifsSection(info.roomId)
  const addChannelsSection = useAddChannelsSection(info.roomId)
  const scribeSection = useScribeSection(info.roomId)
  const publicPageSection = usePublicPageSection(info.roomId)
  useEffect(() => {
    if (!picture) return undefined
    const url = URL.createObjectURL(picture)
    setPreview(url)
    return () => {
      URL.revokeObjectURL(url)
    }
  }, [picture])

  if (isAssigning) {
    return (
      <RoomPermissions
        roomId={info.roomId}
        onBack={() => {
          setIsAssigning(false)
        }}
      />
    )
  }

  const save = async (): Promise<void> => {
    // An empty name is said, never a silent disabled button (RGAA 11.10)
    if (name.trim() === '') {
      setIsNameMissing(true)
      nameInput.current?.focus()
      return
    }
    setIsSaving(true)
    setProblem(null)
    const results = []
    if (!isDirect && name.trim() !== info.name) {
      results.push(
        await app.rooms.saveRoomSettings(info.roomId, { name }, 'pointer')
      )
    }
    if (!isDirect && topic.trim() !== (info.description ?? '')) {
      results.push(
        await app.rooms.saveRoomSettings(info.roomId, { topic }, 'pointer')
      )
    }
    if (!isDirect && picture) {
      results.push(
        await app.rooms.saveRoomAvatar(
          info.roomId,
          {
            name: picture.name,
            mimeType: picture.type,
            data: new Uint8Array(await picture.arrayBuffer())
          },
          'pointer'
        )
      )
    }
    if (isDirect && contact && name.trim() !== info.name) {
      // Someone not yet in the address book joins it under that name
      const person = { userId: contact.userId, displayName: name.trim() }
      const result = contact.contactId
        ? await app.contacts.updateContact?.(
            contact.contactId,
            person,
            'pointer'
          )
        : await app.contacts.addContact?.(person, 'pointer')
      if (result) results.push(result)
      // The name shows in the list, the conversations, the members and
      // the « @ » suggestions too (D302)
      void queryClient.invalidateQueries({
        queryKey: addressBookQuery(app, accountKey).queryKey
      })
      void refreshAccount(queryClient, accountKey)
    }
    if (encrypt && !isEncrypted) {
      results.push(await app.rooms.encryptRoom(info.roomId, 'pointer'))
    }
    if (!isDirect && access && permissions?.canSetJoinRules) {
      const joinRule =
        chosenRule !== null && chosenRule !== access.joinRule
          ? chosenRule
          : undefined
      const isListed =
        canList && chosenListed !== null && chosenListed !== access.isListed
          ? chosenListed
          : undefined
      if (joinRule !== undefined || isListed !== undefined) {
        results.push(
          await app.rooms.saveRoomAccess(
            info.roomId,
            { joinRule, isListed },
            'pointer'
          )
        )
        void queryClient.invalidateQueries({
          queryKey: roomAccessQuery(app, accountKey, info.roomId).queryKey
        })
        void refreshAccount(queryClient, accountKey)
      }
    }
    setIsSaving(false)
    const failed = results.find(result => !result.ok)
    // The server will not list rooms: stop offering it, the alert says why
    if (failed?.error === 'listing_refused') setIsListingRefused(true)
    if (failed) {
      setProblem(
        t('settings.failed', { reason: describeError(t, failed.error) })
      )
    } else onClose()
  }
  const ownership = permissions ? ownershipAction(permissions) : null
  const sections = [
    ...(suggestionsSection ? [suggestionsSection] : []),
    // A space has no composer: its GIFs mean nothing
    ...(gifsSection && !isSpace ? [gifsSection] : []),
    ...(addChannelsSection ? [addChannelsSection] : []),
    ...(scribeSection ? [scribeSection] : []),
    ...(publicPageSection ? [publicPageSection] : [])
  ]

  return (
    <DetailPage
      data-testid="edit-room"
      isInScroller
      header={
        <PaneHeader
          level={1}
          focusKey={`edit-${info.roomId}`}
          title={t('info.edit')}
          navigation={
            <IconAction
              label={t('common.back')}
              data-testid="edit-room-back"
              onClick={onClose}
            >
              <Icon icon={Previous} />
            </IconAction>
          }
          actions={
            <Button
              size="small"
              data-testid="edit-room-save"
              disabled={isSaving}
              onClick={() => {
                void save()
              }}
            >
              {t('info.done')}
            </Button>
          }
        />
      }
    >
      <DetailHero>
        {isDirect ? null : (
          <>
            <Stack align="center" paddingY={1}>
              <CornerBadge
                icon={<Icon icon={Pen} />}
                label={t('settings.avatar')}
                data-testid="edit-room-avatar"
                onClick={() => avatarInput.current?.click()}
              >
                <NameAvatar
                  name={name || info.name}
                  size={96}
                  src={preview ?? current ?? undefined}
                />
                <input
                  ref={avatarInput}
                  type="file"
                  accept="image/*"
                  hidden
                  data-testid="edit-room-avatar-input"
                  onChange={event => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (file) setPicture(file)
                  }}
                />
              </CornerBadge>
            </Stack>
            <Stack paddingX={2} gap={2}>
              <TextField
                fullWidth
                label={t('create.name')}
                value={name}
                required
                error={isNameMissing && name.trim() === ''}
                helperText={
                  isNameMissing && name.trim() === ''
                    ? t('create.nameRequired')
                    : lengthHint(name, MAX_NAME_LENGTH)
                }
                inputRef={nameInput}
                slotProps={{
                  htmlInput: {
                    maxLength: MAX_NAME_LENGTH,
                    'data-testid': 'edit-room-name'
                  }
                }}
                onChange={event => {
                  setName(event.target.value)
                }}
              />
              <TextField
                fullWidth
                multiline
                minRows={2}
                label={t('create.topic')}
                value={topic}
                helperText={t('info.topicHelp')}
                slotProps={{ htmlInput: { 'data-testid': 'edit-room-topic' } }}
                onChange={event => {
                  setTopic(event.target.value)
                }}
              />
            </Stack>
          </>
        )}
        {isDirect && contact ? (
          <Stack paddingX={2}>
            <TextField
              fullWidth
              label={t('create.name')}
              value={name}
              required
              error={isNameMissing && name.trim() === ''}
              helperText={
                isNameMissing && name.trim() === ''
                  ? t('create.nameRequired')
                  : lengthHint(name, MAX_NAME_LENGTH)
              }
              inputRef={nameInput}
              slotProps={{
                htmlInput: {
                  maxLength: MAX_NAME_LENGTH,
                  'data-testid': 'edit-contact-name'
                }
              }}
              onChange={event => {
                setName(event.target.value)
              }}
            />
          </Stack>
        ) : null}
        {permissions?.canEncrypt && !isEncrypted && !isDirect ? (
          <PanelSurface>
            <Stack paddingY={1.75}>
              <ToggleRow
                icon={<Icon icon={Key} />}
                label={t('create.encrypted')}
                help={t('info.encryptedHelp')}
                checked={encrypt}
                data-testid="edit-room-encrypted"
                onChange={setEncrypt}
              />
            </Stack>
          </PanelSurface>
        ) : null}
        {!isDirect && access && permissions?.canSetJoinRules ? (
          <RoomAccessSettings
            access={access}
            joinRule={chosenRule ?? access.joinRule}
            isListed={chosenListed ?? access.isListed}
            canList={canList}
            isEncrypted={isEncrypted}
            hasPublicPage={hasPublicPage}
            onJoinRule={rule => {
              setChosenRule(rule)
              // « Public » means listed too, which can still be turned off
              if (rule === 'public' && canList) setChosenListed(true)
            }}
            onListed={setChosenListed}
          />
        ) : null}
        {problem ? (
          <Stack paddingX={2}>
            <Alert severity="error" role="alert">
              {problem}
            </Alert>
          </Stack>
        ) : null}
        {isDirect ? null : (
          <>
            <GroupLabel isHidden>{t('info.roomSettings')}</GroupLabel>
            <PanelCard sections={sections} />
            {/* Under the switch of the public page: its cover and colour (D350) */}
            <PageStyleSettings roomId={info.roomId} />
            {isSpace ? null : <MoveToSpaceAction roomId={info.roomId} />}
            {permissions?.canSetLevels ? (
              <div>
                <GroupLabel>{t('info.administration')}</GroupLabel>
                <PanelSurface>
                  <PanelAction
                    data-testid="edit-assign-roles"
                    icon={<Icon icon={AssignAdmin} />}
                    label={t('permissions.assign')}
                    trailing={
                      <>
                        <Typography variant="body2" color="text.secondary">
                          {staffCount}
                        </Typography>
                        <Icon icon={Next} />
                      </>
                    }
                    onClick={() => {
                      setIsAssigning(true)
                    }}
                  />
                  {/* Hand the room over below v12 (D95), add an owner from v12 (D346) */}
                  {ownership ? (
                    <PanelAction
                      data-testid="edit-ownership"
                      icon={<Icon icon={Exchange} />}
                      label={t(
                        ownership === 'transfer'
                          ? 'members.transferOwnership'
                          : 'members.addOwner'
                      )}
                      hint={
                        ownership === 'addOwner'
                          ? t('members.addOwnerHelp')
                          : undefined
                      }
                      trailing={<Icon icon={Next} />}
                      onClick={() => {
                        setIsOwnershipOpen(true)
                      }}
                    />
                  ) : null}
                </PanelSurface>
                {ownership && isOwnershipOpen ? (
                  <RoomOwnershipDialog
                    roomId={info.roomId}
                    action={ownership}
                    permissions={permissions}
                    onClose={() => {
                      setIsOwnershipOpen(false)
                    }}
                  />
                ) : null}
              </div>
            ) : null}
            <div>
              <GroupLabel>{t('info.dangerZone')}</GroupLabel>
              <PanelSurface>
                <RoomSettings
                  info={info}
                  titleKind={titleKind}
                  isOpenToAll={isOpenToAll}
                  hint={t('info.leaveHint')}
                />
              </PanelSurface>
            </div>
          </>
        )}
      </DetailHero>
    </DetailPage>
  )
}
