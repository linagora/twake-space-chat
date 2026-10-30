import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState, type ReactElement } from 'react'
import { useLocation, useNavigate } from 'react-router'

import { Alert, Box, Button } from '@linagora/twake-mui'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type PublicRoom } from '@/domain/roomManagement'
import { type IndexedMessage } from '@/domain/search'
import { RoomRow } from '@/ds/RoomRow/RoomRow'
import { Spotlight, SpotlightSection } from '@/ds/Spotlight/Spotlight'
import { Stack } from '@/ds/Stack/Stack'

import { ShortcutsDialog } from './ShortcutsDialog'
import { useChatApp } from './chatAppContext'
import { createPath } from './createPath'
import { useDisplayPreferences } from './displayPreferences'
import { chatKeys, roomListQuery } from './queries'
import { rankRooms, roomLabel } from './rankRooms'
import { roomBadgeKind } from './roomBadgeKind'
import { describeLastMessage, describeTime } from './roomRowText'
import { useI18n } from './useI18n'

/** The directory is asked once the user stops typing for this long. */
const SEARCH_DELAY_MS = 250

type Option =
  | { kind: 'joined'; roomId: string; entry: RoomListEntry }
  | { kind: 'directory'; roomId: string; room: PublicRoom }
  | { kind: 'message'; roomId: string; message: IndexedMessage }

/**
 * Spotchat, Ctrl+K (⌘K on a Mac) anywhere, again to close it: the
 * conversations of the user first, then, as soon as something is typed, the
 * channels of the homeserver anyone may join (D42) and the messages this
 * device has read (the local index, D21). Enter opens the room, joining it
 * on the way, or the message at its place.
 */
export function QuickSwitcher(): ReactElement | null {
  const { t, lang } = useI18n()
  const { clock } = useDisplayPreferences()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [term, setTerm] = useState('')
  const [active, setActive] = useState(0)
  const [hasJoinFailed, setHasJoinFailed] = useState(false)
  const [hasAsked, setHasAsked] = useState(false)
  const [hasShortcuts, setHasShortcuts] = useState(false)
  const listId = useId()
  const field = useRef<HTMLInputElement>(null)
  // The letters typed go to the field as soon as it shows
  useEffect(() => {
    if (isOpen) requestAnimationFrame(() => field.current?.focus())
  }, [isOpen])
  useEffect(() => {
    const timer = setTimeout(() => {
      setTerm(query.trim())
    }, SEARCH_DELAY_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [query])
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  const { data: publicRooms = [], isFetching: isSearchingDirectory } = useQuery(
    {
      queryKey: chatKeys.publicRooms(accountKey, term),
      queryFn: () => app.rooms.fetchPublicRooms(term),
      enabled: isOpen && term !== ''
    }
  )
  const { data: foundMessages = [] } = useQuery({
    queryKey: chatKeys.spotchatMessages(accountKey, term),
    queryFn: () =>
      app.messages.searchAllMessages(
        term,
        entries.map(entry => entry.room.id)
      ),
    enabled: isOpen && term !== ''
  })

  useEffect(() => {
    const toggle = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (isOpen) {
          setIsOpen(false)
          return
        }
        setQuery('')
        setTerm('')
        setActive(0)
        setHasJoinFailed(false)
        setHasAsked(false)
        setIsOpen(true)
        app.tracking.trackUiAction({
          name: 'quick_switcher_opened',
          input: 'keyboard'
        })
      }
    }
    document.addEventListener('keydown', toggle)
    return () => {
      document.removeEventListener('keydown', toggle)
    }
  }, [app, isOpen])

  const shortcuts = hasShortcuts ? (
    <ShortcutsDialog
      onClose={() => {
        setHasShortcuts(false)
      }}
    />
  ) : null
  if (!isOpen) return shortcuts
  const joined: Option[] = rankRooms(entries, query).map(entry => ({
    kind: 'joined',
    roomId: entry.room.id,
    entry
  }))
  const joinedIds = new Set(entries.map(entry => entry.room.id))
  // A stale answer of the directory never shows once the field is cleared
  const directory: Option[] =
    query.trim() === ''
      ? []
      : publicRooms
          .filter(room => !joinedIds.has(room.roomId))
          .map(room => ({ kind: 'directory', roomId: room.roomId, room }))
  // Only in the rooms still joined: a room left keeps its messages in the index
  const messages: Option[] =
    query.trim() === ''
      ? []
      : foundMessages
          .filter(message => joinedIds.has(message.roomId))
          .map(message => ({
            kind: 'message',
            roomId: message.roomId,
            message
          }))
  const roomNames = new Map(
    entries.map(entry => [entry.room.id, roomLabel(entry)])
  )
  const options = [...joined, ...directory, ...messages]
  // Nothing to open by that name: offer to create it, once the directory
  // answered (no flicker while the user types)
  const canCreate =
    query.trim() !== '' &&
    term === query.trim() &&
    !isSearchingDirectory &&
    joined.length === 0 &&
    directory.length === 0
  const current = Math.min(active, options.length - 1)
  const optionId = (index: number): string => `${listId}-${String(index)}`

  const openRoom = async (
    option: Option,
    input: 'keyboard' | 'pointer'
  ): Promise<void> => {
    if (option.kind === 'directory') {
      // On approval (knock): a request, and no room to open until it is accepted
      const isOnApproval = option.room.access === 'approval'
      const result = isOnApproval
        ? await app.pages.followPage(option.room, input)
        : await app.rooms.joinRoom(option.roomId, input)
      setHasJoinFailed(!result.ok)
      setHasAsked(result.ok && isOnApproval)
      if (!result.ok || isOnApproval) return
      void queryClient.invalidateQueries({
        queryKey: roomListQuery(app, accountKey).queryKey
      })
    }
    setIsOpen(false)
    app.tracking.trackUiAction({
      name: 'quick_switcher_room_opened',
      input,
      isFromDirectory: option.kind === 'directory',
      isMessage: option.kind === 'message'
    })
    const at =
      option.kind === 'message'
        ? `?event=${encodeURIComponent(option.message.messageId)}&q=${encodeURIComponent(term)}`
        : ''
    // A room picked here is one to write in, even from the keyboard (Dxxx)
    void navigate(`/rooms/${encodeURIComponent(option.roomId)}${at}`, {
      state: option.kind === 'message' ? null : { compose: true }
    })
  }

  const row = (option: Option, index: number): ReactElement => {
    const shared = {
      optionId: optionId(index),
      isSelected: index === current,
      'data-testid': 'switcher-option',
      onOpen: () => {
        void openRoom(option, 'pointer')
      }
    }
    if (option.kind === 'message') {
      const { message } = option
      return (
        <RoomRow
          key={message.messageId}
          {...shared}
          name={roomNames.get(message.roomId) ?? message.roomId}
          previewQuery={query}
          time={new Date(message.sentAt).toLocaleDateString(lang)}
          preview={`${message.senderName}: ${message.text}`}
          kind="channel"
          unreadCount={0}
          hasMention={false}
          unreadLabel=""
        />
      )
    }
    if (option.kind === 'directory') {
      const { room } = option
      const members = t(
        room.access === 'approval' ? 'switcher.ask' : 'switcher.join',
        { smart_count: room.memberCount }
      )
      return (
        <RoomRow
          key={option.roomId}
          {...shared}
          name={room.name}
          query={query}
          preview={room.topic ? `${members} · ${room.topic}` : members}
          kind="channel"
          unreadCount={0}
          hasMention={false}
          unreadLabel=""
        />
      )
    }
    const { entry } = option
    return (
      <RoomRow
        key={option.roomId}
        {...shared}
        name={roomLabel(entry)}
        query={query}
        time={describeTime(entry, lang, clock)}
        {...describeLastMessage(entry, t, lang)}
        kind={roomBadgeKind(entry.room)}
        unreadCount={entry.unread.unreadCount}
        hasMention={entry.unread.mentionCount > 0}
        unreadLabel={t('rooms.unread', {
          smart_count: entry.unread.unreadCount
        })}
      />
    )
  }

  return (
    <Spotlight
      label={t('switcher.title')}
      placeholder={t('switcher.placeholder')}
      value={query}
      inputRef={field}
      inputProps={{
        'data-testid': 'switcher-input',
        role: 'combobox',
        'aria-expanded': options.length > 0,
        'aria-controls': listId,
        'aria-activedescendant':
          options.length > 0 ? optionId(current) : undefined
      }}
      hints={[
        { keys: '↑↓', label: t('switcher.move') },
        { keys: '↵', label: t('switcher.open') },
        { keys: 'Esc', label: t('switcher.close') }
      ]}
      onClose={() => {
        setIsOpen(false)
      }}
      onChange={value => {
        setQuery(value)
        setActive(0)
        setHasJoinFailed(false)
        setHasAsked(false)
      }}
      onKeyDown={event => {
        if (
          (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
          options.length > 0
        ) {
          event.preventDefault()
          const step = event.key === 'ArrowDown' ? 1 : -1
          setActive((current + step + options.length) % options.length)
        }
        const chosen = options[current]
        if (event.key === 'Enter' && chosen) {
          event.preventDefault()
          void openRoom(chosen, 'keyboard')
        }
      }}
    >
      {hasJoinFailed && (
        <Alert severity="error" role="alert" data-testid="switcher-error">
          {t('switcher.joinFailed')}
        </Alert>
      )}
      {hasAsked && (
        <Alert severity="success" role="status" data-testid="switcher-asked">
          {t('switcher.asked')}
        </Alert>
      )}
      {canCreate ? (
        <Stack direction="row" paddingX={1.5} paddingY={1}>
          <Button
            data-testid="switcher-create"
            onClick={() => {
              app.tracking.trackUiAction({
                name: 'quick_switcher_create_chosen',
                input: 'pointer'
              })
              // The name typed when no room matched, on the page of a new one
              void navigate(
                createPath('group', pathname, { name: query.trim() })
              )
              setIsOpen(false)
            }}
          >
            {t('switcher.create', { name: query.trim() })}
          </Button>
        </Stack>
      ) : null}
      <Box id={listId} role="listbox" aria-label={t('switcher.title')}>
        {joined.length > 0 && (
          <SpotlightSection
            title={t('switcher.joined')}
            data-testid="switcher-rooms"
          >
            {joined.map(row)}
          </SpotlightSection>
        )}
        {directory.length > 0 && (
          <SpotlightSection
            title={t('switcher.directory')}
            data-testid="switcher-directory"
          >
            {directory.map((option, index) =>
              row(option, joined.length + index)
            )}
          </SpotlightSection>
        )}
        {messages.length > 0 && (
          <SpotlightSection
            title={t('switcher.messages')}
            data-testid="switcher-messages"
          >
            {messages.map((option, index) =>
              row(option, joined.length + directory.length + index)
            )}
          </SpotlightSection>
        )}
      </Box>
      <Stack direction="row" paddingX={1.5} paddingY={1}>
        <Button
          data-testid="switcher-shortcuts"
          onClick={() => {
            app.tracking.trackUiAction({
              name: 'shortcuts_opened',
              source: 'quick_search',
              input: 'pointer'
            })
            setIsOpen(false)
            setHasShortcuts(true)
          }}
        >
          {t('help.shortcuts')}
        </Button>
      </Stack>
    </Spotlight>
  )
}
