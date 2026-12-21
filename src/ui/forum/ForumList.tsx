import { useState, type ReactElement } from 'react'

import { Icon, Plus, Warn } from '@linagora/twake-icons'
import { Button } from '@linagora/twake-mui'

import { type InputMethod } from '@/application/analytics/events'
import {
  forumTagsOf,
  type ForumFilter,
  type ForumPost,
  type ForumSort
} from '@/domain/forum'
import { EmptyState } from '@/ds/EmptyState/EmptyState'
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
import { useHideDone } from './useHideDone'

const FILTERS = [
  'all',
  'bug',
  'idea',
  'open',
  'closed'
] as const satisfies readonly ForumFilter[]
const SORTS = ['votes', 'recent'] as const satisfies readonly ForumSort[]

function CloseNotice({ count }: { count: number | null }): ReactElement {
  const { t } = useI18n()
  if (count === null)
    return <Notice testId="forum-notice-space" title={'\u00a0'} />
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
  const [hidesDone, toggleHideDone] = useHideDone()
  const { vote } = useForumVote(roomId)
  const { shown, closeCount } = listForum(posts, {
    query,
    filter,
    sort,
    hidesDone
  })
  return (
    <>
      <Stack
        direction="row"
        gap={1.5}
        paddingX={2}
        paddingY={1}
        align="center"
        wrap
      >
        <Stack basis="14rem">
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
      {query.trim() === '' ? null : (
        <Stack paddingX={2.5} paddingY={1.5} role="status">
          <CloseNotice count={closeCount} />
        </Stack>
      )}
      <Stack direction="row" gap={1} align="center" paddingY={1} wrap>
        <Stack grow basis="320px">
          <FilterChips
            scrollLabels={{
              more: t('common.moreFilters'),
              back: t('common.previousFilters')
            }}
            label={t('forum.filters')}
            data-testid="forum-filter"
            options={[
              ...FILTERS.map(value => ({
                value: value as ForumFilter,
                label: t(`forum.filter.${value}`)
              })),
              ...forumTagsOf(posts).map(tag => ({
                value: `tag:${tag}` as const,
                label: tag,
                'data-testid': `forum-filter-tag-${tag.toLowerCase()}`
              }))
            ]}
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
        <Stack width="max-content">
          <FilterChips
            label={t('forum.hideDone')}
            options={[
              {
                value: 'hideDone',
                label: t('forum.hideDone'),
                'data-testid': 'forum-hide-done'
              }
            ]}
            value={hidesDone ? 'hideDone' : null}
            onChange={toggleHideDone}
          />
        </Stack>
      </Stack>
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
          initialTitle={closeCount === 0 ? query.trim() : ''}
          onClose={() => {
            setIsWriting(false)
          }}
        />
      ) : null}
    </>
  )
}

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
    <EmptyState
      isInline
      data-testid={isForumEmpty ? 'forum-empty' : 'forum-no-match'}
      image="/images/empty-chat.svg"
      title={t(isForumEmpty ? 'forum.empty' : 'forum.noMatch')}
    />
  )
}
