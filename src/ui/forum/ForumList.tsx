import { useState, type ReactElement } from 'react'

import { Icon, Plus, Warn } from '@linagora/twake-icons'
import { Alert, Button, Typography } from '@linagora/twake-mui'

import { type InputMethod } from '@/application/analytics/events'
import {
  type ForumFilter,
  type ForumPost,
  type ForumSort
} from '@/domain/forum'
import { FilterChips } from '@/ds/FilterChips/FilterChips'
import { ListRows } from '@/ds/ListRow/ListRow'
import { Notice } from '@/ds/Notice/Notice'
import { SearchField } from '@/ds/SearchField/SearchField'
import { Stack } from '@/ds/Stack/Stack'

import { useI18n } from '../useI18n'
import { ForumPostRow } from './ForumPostRow'
import { NewPostDialog } from './NewPostDialog'
import { listForum } from './shownPosts'
import { useForumVote } from './useForumVote'

const FILTERS = [
  'all',
  'bug',
  'idea',
  'open'
] as const satisfies readonly ForumFilter[]
const SORTS = ['votes', 'recent'] as const satisfies readonly ForumSort[]

/** « Already reported? 2 close posts… », or that nothing is close. */
function CloseNotice({ count }: { count: number }): ReactElement {
  const { t } = useI18n()
  return (
    <Notice
      testId="forum-notice"
      icon={Warn}
      title={
        count > 0
          ? t('forum.similar', { smart_count: count })
          : t('forum.nothingClose')
      }
    />
  )
}

/**
 * The search and « New post », the filters and sorts, and the posts. The
 * search narrows the list to the close posts, to find a duplicate before
 * posting; its words become the title of the new post when nothing was close.
 * Used by: ForumView.
 */
export function ForumList({
  roomId,
  posts,
  openPostId,
  onOpenPost
}: {
  roomId: string
  posts: readonly ForumPost[]
  openPostId: string | null
  onOpenPost: (postId: string, input: InputMethod) => void
}): ReactElement {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<ForumFilter>('all')
  const [sort, setSort] = useState<ForumSort>('votes')
  const [isWriting, setIsWriting] = useState(false)
  const { vote, isFailed } = useForumVote(roomId)
  const { shown, closeCount } = listForum(posts, { query, filter, sort })
  return (
    <>
      <Stack direction="row" gap={1.5} paddingX={2} align="center">
        <Stack grow>
          <SearchField
            placeholder={t('forum.search')}
            value={query}
            onChange={event => {
              setQuery(event.target.value)
            }}
            onClear={() => {
              setQuery('')
            }}
            componentsProps={{
              inputBase: {
                inputProps: {
                  type: 'search',
                  'data-testid': 'forum-search'
                }
              }
            }}
          />
        </Stack>
        <Stack width="max-content">
          <Button
            variant="contained"
            data-testid="forum-new-post"
            startIcon={<Icon icon={Plus} size={18} />}
            onClick={() => {
              setIsWriting(true)
            }}
          >
            {t('forum.newPost')}
          </Button>
        </Stack>
      </Stack>
      {closeCount === null ? null : (
        <Stack paddingX={2.5} paddingY={1.5}>
          <CloseNotice count={closeCount} />
        </Stack>
      )}
      <Stack direction="row" gap={1} align="center" paddingY={1}>
        <Stack grow>
          <FilterChips
            label={t('forum.filters')}
            data-testid="forum-filter"
            options={FILTERS.map(value => ({
              value,
              label: t(`forum.filter.${value}`)
            }))}
            value={filter}
            onChange={setFilter}
          />
        </Stack>
        <Stack width="max-content">
          <FilterChips
            label={t('forum.sorts')}
            data-testid="forum-sort"
            options={SORTS.map(value => ({
              value,
              label: t(`forum.sort.${value}`)
            }))}
            value={sort}
            onChange={setSort}
          />
        </Stack>
      </Stack>
      {isFailed ? (
        <Stack paddingX={2} paddingBottom={1}>
          <Alert severity="error" role="alert">
            {t('forum.voteFailed')}
          </Alert>
        </Stack>
      ) : null}
      <Stack grow scroll>
        <ListRows hasAvatars={false} isSpaced aria-label={t('forum.list')}>
          {shown.map(post => (
            <ForumPostRow
              key={post.id}
              post={post}
              isOpen={post.id === openPostId}
              onOpen={() => {
                onOpenPost(post.id, 'pointer')
              }}
              onVote={() => {
                vote(post)
              }}
            />
          ))}
        </ListRows>
        <Empty
          isForumEmpty={posts.length === 0}
          isFiltered={shown.length === 0 && closeCount === null}
        />
      </Stack>
      {isWriting ? (
        <NewPostDialog
          roomId={roomId}
          // What was typed when nothing was close becomes the title
          initialTitle={closeCount === 0 ? query.trim() : ''}
          onClose={() => {
            setIsWriting(false)
          }}
        />
      ) : null}
    </>
  )
}

/** The forum has no post yet, or the filter keeps none. */
function Empty({
  isForumEmpty,
  isFiltered
}: {
  isForumEmpty: boolean
  isFiltered: boolean
}): ReactElement | null {
  const { t } = useI18n()
  if (!isForumEmpty && !isFiltered) return null
  return (
    <Stack padding={3}>
      <Typography
        align="center"
        color="text.secondary"
        data-testid={isForumEmpty ? 'forum-empty' : 'forum-no-match'}
      >
        {t(isForumEmpty ? 'forum.empty' : 'forum.noMatch')}
      </Typography>
    </Stack>
  )
}
