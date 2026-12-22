import { type ReactElement } from 'react'

import { Autocomplete, Chip, TextField } from '@linagora/twake-mui'

import {
  MAX_FORUM_TAG_LENGTH,
  MAX_FORUM_TAGS,
  normalizeForumTags
} from '@/domain/forum'

import { useI18n } from '../useI18n'

/**
 * The free tags of a new post: a « Tags » field where Enter turns what is
 * typed into a chip and Backspace on the empty field takes the last one back.
 * A tag that is empty, already there (any case), over the length limit, or
 * the sixth, is not added.
 *
 * Used by: NewPostDialog.
 */
export function TagsField({
  tags,
  onChange
}: {
  tags: readonly string[]
  onChange: (tags: string[]) => void
}): ReactElement {
  const { t } = useI18n()
  return (
    <Autocomplete
      multiple
      freeSolo
      options={[]}
      value={[...tags]}
      onChange={(_event, next) => {
        const kept = normalizeForumTags(next).filter(
          tag => tag.length <= MAX_FORUM_TAG_LENGTH
        )
        if (kept.length <= MAX_FORUM_TAGS) onChange(kept)
      }}
      renderValue={(value, getItemProps) =>
        value.map((tag, index) => {
          const { key, ...props } = getItemProps({ index })
          return (
            <Chip
              key={key}
              {...props}
              size="small"
              label={tag}
              data-testid="forum-form-tag"
            />
          )
        })
      }
      renderInput={params => (
        <TextField
          {...params}
          margin="normal"
          label={t('forum.form.tags')}
          slotProps={{
            ...params.slotProps,
            htmlInput: {
              ...params.slotProps.htmlInput,
              'data-testid': 'forum-form-tags'
            }
          }}
        />
      )}
    />
  )
}
