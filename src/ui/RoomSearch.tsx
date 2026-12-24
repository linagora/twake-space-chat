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

import { ShowMore } from './ShowMore'
import { useChatApp } from './chatAppContext'
import { membersQuery } from './queries'
import { highlightFound, setRoomSearchMatches } from './roomSearchMatches'
import { focusRow, useFocusAfterMore } from './useFocusAfterMore'
import { useI18n } from './useI18n'
import { type MessagePage, mergeMessages, useShowMore } from './useShowMore'

const SHOWS_ADVANCED = false as boolean

export function RoomSearch({
  roomId,
  onShown,
  onBack
}: {
  roomId: string
  onBack?: () => void
  onShown: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const [, setSearchParams] = useSearchParams()
  const show = (messageId: string): void => {
    setSearchParams(params => {
      params.set('event', messageId)
      params.set('q', query)
      return params
    })
  }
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
  // The answer of the submission: « Search older » replaces `result`, not it
  const [submitted, setSubmitted] = useState<SearchMessagesResult | null>(null)
  const pages = useShowMore(
    result && submitted,
    result?.ok ? result : undefined,
    async after => {
      const page = await app.messages.searchMessages(
        roomId,
        filter,
        'keyboard',
        after
      )
      if (!page.ok) throw new Error(page.error)
      return page
    }
  )
  const highlight = (page: MessagePage): void => {
    highlightFound(accountKey, roomId, query, page)
  }
  const markMore = useFocusAfterMore(
    pages.shown.length,
    pages.hasMore,
    index => {
      focusRow('search-result', index)
    }
  )
  const showMore = async (): Promise<void> => {
    markMore()
    const added = await pages.showMore()
    if (added) highlight(added)
  }
  const countText = (count: number): string =>
    t(
      pages.next === null ? 'info.searchResults' : 'info.searchResultsAtLeast',
      { smart_count: count }
    )
  const isEmpty = !!result?.ok && pages.all.length === 0 && pages.next === null
  const { data: members = [] } = useQuery(membersQuery(app, accountKey, roomId))
  const filter = {
    query,
    senderId: !isAdvanced || senderId === '' ? null : senderId,
    since: !isAdvanced || since === '' ? null : new Date(since).getTime(),
    hasFile: isAdvanced && hasFile
  }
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
        run.controller.signal,
        pages.all.map(message => message.messageId)
      )
      return { found, run }
    },
    onSuccess: ({ found, run }) => {
      if (run.dropped || !found.ok) return
      // The older search reads this device only: the pages of the server stay
      const messages = mergeMessages(found.messages, pages.all)
      if (found.stop === 'found') pages.reveal(messages.length)
      const isServerAsked = !!result?.ok && result.isServerAsked
      setResult({ ...found, messages, next: pages.next, isServerAsked })
      setOlderOutcome(
        found.stop === 'found'
          ? countText(messages.length)
          : t(`info.searchOlder_${found.stop}`)
      )
      highlight({ messages, next: pages.next })
      if (pages.all.length === 0) {
        const newest = messages[0]
        if (newest) show(newest.messageId)
      }
    },
    onError: () => {
      setOlderOutcome(t('info.searchOlder_failed'))
    }
  })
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
      setSubmitted(found)
      if (!found.ok) return
      highlight(found)
      const newest = found.messages[0]
      if (newest) show(newest.messageId)
      else hideFound()
    }
  })

  return (
    <Stack paddingX={2} paddingY={1} gap={1}>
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
        <Stack grow>
          <SearchField
            size="small"
            placeholder={t('info.searchPlaceholder')}
            value={query}
            onChange={event => {
              setQuery(event.target.value)
              cancelOlder()
              setResult(null)
              setRoomSearchMatches(accountKey, roomId, null)
            }}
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
      <LiveStatus
        text={
          olderOutcome ||
          (isEmpty
            ? t('info.searchNone')
            : pages.all.length > 0
              ? countText(pages.all.length)
              : '')
        }
      />
      {isEmpty ? (
        <CenteredState text={t('info.searchNone')} data-testid="search-empty" />
      ) : null}
      {result?.ok && !result.isComplete ? (
        <Stack gap={1} data-testid="search-incomplete">
          {pages.all.length === 0 ? (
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
      {result?.ok && pages.all.length > 0 ? (
        <Stack data-testid="search-results">
          <Typography variant="caption" color="text.secondary">
            {countText(pages.all.length)}
            {result.isComplete || result.isServerAsked ? null : (
              <>
                <br />
                {t('info.searchIncomplete')}
              </>
            )}
          </Typography>
          <List dense>
            {pages.shown.map(message => (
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
      {result?.ok && pages.hasMore ? (
        <ShowMore
          data-testid="search-more"
          hasFailed={pages.hasFailed}
          onClick={() => {
            void showMore()
          }}
        />
      ) : null}
    </Stack>
  )
}
