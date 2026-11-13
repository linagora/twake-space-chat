import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import { Account, Icon, Peoples, Previous } from '@linagora/twake-icons'
import {
  Button,
  Checkbox,
  CircularProgress,
  Collapse,
  FormControlLabel,
  ListItemIcon,
  MenuItem,
  TextField,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Typography
} from '@linagora/twake-mui'

import { type SearchMessagesResult } from '@/application/useCases/search'
import { CenteredState } from '@/ds/CenteredState/CenteredState'
import { Highlight } from '@/ds/Highlight/Highlight'
import { IconAction } from '@/ds/IconAction/IconAction'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { SearchField } from '@/ds/SearchField/SearchField'
import { Stack } from '@/ds/Stack/Stack'
import { UNFOLD } from '@/ds/motion'

import { useChatApp } from './chatAppContext'
import { membersQuery } from './queries'
import { setRoomSearchMatches } from './roomSearchMatches'
import { useI18n } from './useI18n'

// ponytail: the author, date and file filters are hidden for now (D-Clément,
// 2026-10-19); flip to bring them back, the code stays.
const SHOWS_ADVANCED = false as boolean

export function RoomSearch({
  roomId,
  onShown,
  onBack
}: {
  roomId: string
  /** The way back to the info: the field then sits beside an arrow. */
  onBack?: () => void
  /** A result opened: the info panel gives way to the conversation. */
  onShown: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const [, setSearchParams] = useSearchParams()
  // A message found opens in the conversation
  const show = (messageId: string): void => {
    setSearchParams(params => {
      params.set('event', messageId)
      params.set('q', query)
      return params
    })
  }
  // No match, or a cleared search: no message stays highlighted
  const hideFound = (): void => {
    setSearchParams(params => {
      params.delete('event')
      params.delete('q')
      return params
    })
  }
  const [query, setQuery] = useState('')
  const [senderId, setSenderId] = useState('')
  const [since, setSince] = useState('')
  const [hasFile, setHasFile] = useState(false)
  const [isAdvanced, setIsAdvanced] = useState(false)
  const [result, setResult] = useState<SearchMessagesResult | null>(null)
  const { data: members = [] } = useQuery(membersQuery(app, accountKey, roomId))
  const filter = {
    query,
    // Folded, the advanced search filters nothing
    senderId: !isAdvanced || senderId === '' ? null : senderId,
    since: !isAdvanced || since === '' ? null : new Date(since).getTime(),
    hasFile: isAdvanced && hasFile
  }
  // The run of « Search older » on screen: « Stop » ends it and keeps what it
  // found, cancelling it (new words, another room) drops what it finds
  const olderRun = useRef<{ controller: AbortController; dropped: boolean }>(
    null
  )
  const [olderOutcome, setOlderOutcome] = useState('')
  const [hasRunOlder, setHasRunOlder] = useState(false)
  const older = useMutation({
    mutationFn: async () => {
      const run = { controller: new AbortController(), dropped: false }
      olderRun.current = run
      setHasRunOlder(true)
      setOlderOutcome(t('info.searchOlderRunning'))
      const found = await app.messages.searchOlderMessages(
        roomId,
        filter,
        run.controller.signal
      )
      return { found, run }
    },
    onSuccess: ({ found, run }) => {
      if (run.dropped || !found.ok) return
      setResult(found)
      setOlderOutcome(
        found.stop === 'found'
          ? t('info.searchResults', { smart_count: found.messages.length })
          : t(`info.searchOlder_${found.stop}`)
      )
      setRoomSearchMatches(
        accountKey,
        roomId,
        found.messages.length === 0
          ? null
          : {
              query,
              messageIds: found.messages.map(message => message.messageId)
            }
      )
      // A new match older than the others: the one on screen stays
      if (!(result?.ok && result.messages.length > 0)) {
        const newest = found.messages[0]
        if (newest) show(newest.messageId)
      }
    },
    onError: () => {
      setOlderOutcome(t('info.searchOlder_failed'))
    }
  })
  // The focus follows the press: on « Stop » while it runs, back after
  const stopButton = useRef<HTMLButtonElement>(null)
  const olderButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (older.isPending) stopButton.current?.focus()
    else if (hasRunOlder) olderButton.current?.focus()
  }, [older.isPending, hasRunOlder])
  const cancelOlder = (): void => {
    if (olderRun.current) olderRun.current.dropped = true
    olderRun.current?.controller.abort()
    older.reset()
    setOlderOutcome('')
    setHasRunOlder(false)
  }
  // Another room, or none: nothing goes on reading in the background
  useEffect(
    () => () => {
      if (olderRun.current) olderRun.current.dropped = true
      olderRun.current?.controller.abort()
    },
    [roomId]
  )
  const search = useMutation({
    mutationFn: () => app.messages.searchMessages(roomId, filter, 'keyboard'),
    onSuccess: found => {
      setResult(found)
      if (!found.ok) return
      // The bar under the header goes through them, from the newest
      setRoomSearchMatches(
        accountKey,
        roomId,
        found.messages.length === 0
          ? null
          : {
              query,
              messageIds: found.messages.map(message => message.messageId)
            }
      )
      const newest = found.messages[0]
      if (newest) show(newest.messageId)
      else hideFound()
    }
  })

  return (
    <Stack paddingX={2} paddingY={1} gap={1}>
      {/* The field is a form of its own (SearchBar of twake-mui): never
          inside another one, whose submit would reload the page */}
      <Stack direction="row" align="center" gap={1}>
        {onBack ? (
          <IconAction
            label={t('info.searchBack')}
            data-testid="search-back"
            onClick={onBack}
          >
            <Icon icon={Previous} />
          </IconAction>
        ) : null}
        {/* The whole width beside the arrow */}
        <Stack grow>
          <SearchField
            size="small"
            placeholder={t('info.searchPlaceholder')}
            value={query}
            onChange={event => {
              setQuery(event.target.value)
              // The result of the former text is no longer the answer
              cancelOlder()
              setResult(null)
              setRoomSearchMatches(accountKey, roomId, null)
            }}
            // Replaces the handler of SearchBar, which spreads its props after
            // it: the page must not be submitted
            onSubmit={event => {
              event.preventDefault()
              cancelOlder()
              search.mutate()
            }}
            onClear={() => {
              cancelOlder()
              setQuery('')
              setResult(null)
              setRoomSearchMatches(accountKey, roomId, null)
              hideFound()
            }}
            componentsProps={{
              inputBase: {
                autoFocus: true,
                inputProps: { 'data-testid': 'room-search' }
              }
            }}
          />
        </Stack>
      </Stack>
      {/* The author, the date and the files: an advanced search, folded */}
      {SHOWS_ADVANCED ? (
        <Stack direction="row">
          <Button
            size="small"
            aria-expanded={isAdvanced}
            data-testid="search-advanced"
            onClick={() => {
              setIsAdvanced(!isAdvanced)
              app.tracking.trackUiAction({
                name: 'room_search_advanced_toggled',
                roomId,
                isOpen: !isAdvanced,
                input: 'pointer'
              })
            }}
          >
            {t('info.searchAdvanced')}
          </Button>
        </Stack>
      ) : null}
      {/* Unfolds under its button (D34), as a space in the room list */}
      <Collapse in={SHOWS_ADVANCED && isAdvanced} {...UNFOLD} unmountOnExit>
        <form
          onSubmit={event => {
            event.preventDefault()
            cancelOlder()
            search.mutate()
          }}
        >
          <Stack gap={1}>
            <TextField
              select
              size="small"
              label={t('info.searchAuthor')}
              value={senderId}
              slotProps={{ htmlInput: { 'data-testid': 'search-author' } }}
              onChange={event => {
                setSenderId(event.target.value)
              }}
            >
              <MenuItem value="" data-testid="search-author-anyone">
                <ListItemIcon>
                  <Icon icon={Peoples} />
                </ListItemIcon>
                {t('info.searchAnyone')}
              </MenuItem>
              {members.map(member => (
                <MenuItem
                  key={member.userId}
                  value={member.userId}
                  data-testid="search-author-option"
                >
                  <ListItemIcon>
                    <Icon icon={Account} />
                  </ListItemIcon>
                  {member.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              type="date"
              size="small"
              label={t('info.searchSince')}
              data-testid="search-since"
              value={since}
              slotProps={{ inputLabel: { shrink: true } }}
              onChange={event => {
                setSince(event.target.value)
              }}
            />
            <FormControlLabel
              control={
                <Checkbox
                  checked={hasFile}
                  data-testid="search-has-file"
                  onChange={event => {
                    setHasFile(event.target.checked)
                  }}
                />
              }
              label={t('info.searchHasFile')}
            />
            <Button
              type="submit"
              variant="contained"
              data-testid="search-submit"
            >
              {t('info.search')}
            </Button>
          </Stack>
        </form>
      </Collapse>
      {/* The count, said when a search ends (WCAG 4.1.3) */}
      <LiveStatus
        text={
          olderOutcome ||
          (result?.ok
            ? result.messages.length === 0
              ? t('info.searchNone')
              : t('info.searchResults', { smart_count: result.messages.length })
            : '')
        }
      />
      {result?.ok && result.messages.length === 0 ? (
        <CenteredState text={t('info.searchNone')} data-testid="search-empty" />
      ) : null}
      {/* Only the history this device has read was searched (D21): the
          older one can be read back, page by page, until something shows */}
      {result?.ok && !result.isComplete ? (
        <Stack gap={1} data-testid="search-incomplete">
          {result.messages.length === 0 ? (
            <Typography variant="caption" color="text.secondary">
              {t('info.searchIncomplete')}
            </Typography>
          ) : null}
          {older.isPending ? (
            <Stack direction="row" align="center" gap={1}>
              <CircularProgress size={16} aria-hidden />
              <Typography
                variant="caption"
                color="text.secondary"
                role="status"
              >
                {t('info.searchOlderRunning')}
              </Typography>
              <Button
                size="small"
                ref={stopButton}
                data-testid="search-older-stop"
                onClick={() => {
                  olderRun.current?.controller.abort()
                }}
              >
                {t('info.searchOlderStop')}
              </Button>
            </Stack>
          ) : (
            <Stack direction="row">
              <Button
                size="small"
                ref={olderButton}
                data-testid="search-older"
                onClick={() => {
                  older.mutate()
                }}
              >
                {t('info.searchOlder')}
              </Button>
            </Stack>
          )}
        </Stack>
      ) : null}
      {result?.ok && result.messages.length > 0 ? (
        <Stack data-testid="search-results">
          <Typography variant="caption" color="text.secondary">
            {result.messages.length === 0
              ? t('info.searchNone')
              : t('info.searchResults', {
                  smart_count: result.messages.length
                })}
            {result.isComplete ? '' : ` ${t('info.searchIncomplete')}`}
          </Typography>
          <List dense>
            {result.messages.slice(0, 20).map(message => (
              <ListItem key={message.messageId} disablePadding>
                <ListItemButton
                  data-testid="search-result"
                  onClick={() => {
                    show(message.messageId)
                    app.tracking.trackUiAction({
                      name: 'search_result_opened',
                      roomId,
                      input: 'pointer'
                    })
                    onShown()
                  }}
                >
                  <ListItemText
                    primary={<Highlight text={message.text} query={query} />}
                    secondary={message.senderName}
                    slotProps={{ primary: { variant: 'body2', noWrap: true } }}
                  />
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        </Stack>
      ) : null}
    </Stack>
  )
}
