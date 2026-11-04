// Local design system: the GIFs tab of the picker of the composer (D63, D276):
// a search field and a grid of previews, each one a button, in the 352 × 552
// panel of the emoji picker. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, Button, ButtonBase, Typography } from '@linagora/twake-mui'

import { PICKER_SIZE } from '../EmojiPicker/PickerPlaceholder'
import { SearchField } from '../SearchField/SearchField'

export interface GifPickerItem {
  id: string
  /** A URL an <img> may load (blob:), null while loading or if it failed. */
  previewUrl: string | null
  /** Its title, the text of the image. */
  label: string
}

export interface GifPickerProps {
  /** Names the panel for screen readers. */
  label: string
  /** Given by the provider, which requires it: neither translated nor changed. */
  searchPlaceholder: string
  query: string
  onQueryChange: (query: string) => void
  gifs: readonly GifPickerItem[]
  isLoading: boolean
  /** Said under the field when there is nothing to show, or it failed. */
  message: string | null
  loadMoreLabel: string
  onLoadMore: (() => void) | null
  onPick: (id: string) => void
  /** The tabs under the grid. */
  footer?: ReactNode
}

export function GifPicker({
  label,
  searchPlaceholder,
  query,
  onQueryChange,
  gifs,
  isLoading,
  message,
  loadMoreLabel,
  onLoadMore,
  onPick,
  footer
}: GifPickerProps): ReactElement {
  return (
    <Box
      role="group"
      aria-label={label}
      data-testid="gif-dialog"
      sx={{
        ...PICKER_SIZE,
        display: 'flex',
        flexDirection: 'column'
      }}
    >
      <Box sx={{ pb: 1 }}>
        <SearchField
          size="small"
          autoFocus
          placeholder={searchPlaceholder}
          value={query}
          data-testid="gif-search"
          onChange={event => {
            onQueryChange(event.target.value)
          }}
        />
      </Box>
      <Box sx={{ flex: 1, minHeight: 72, overflowY: 'auto' }}>
        {message && !isLoading ? (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ p: 1 }}
            data-testid="gif-message"
          >
            {message}
          </Typography>
        ) : null}
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, 1fr)',
            gap: 1
          }}
        >
          {gifs.map(gif => (
            <ButtonBase
              key={gif.id}
              aria-label={gif.label}
              data-testid="gif-item"
              onClick={() => {
                onPick(gif.id)
              }}
              sx={{
                // As a row of the room list
                borderRadius: '12px',
                overflow: 'hidden',
                backgroundColor: 'action.hover',
                aspectRatio: '4 / 3',
                '&.Mui-focusVisible': {
                  outline: '2px solid',
                  outlineColor: 'primary.main',
                  outlineOffset: 2
                }
              }}
            >
              {gif.previewUrl ? (
                <img
                  src={gif.previewUrl}
                  alt={gif.label}
                  loading="lazy"
                  decoding="async"
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : null}
            </ButtonBase>
          ))}
        </Box>
        {onLoadMore ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', mt: 1 }}>
            <Button
              onClick={onLoadMore}
              disabled={isLoading}
              data-testid="gif-more"
            >
              {loadMoreLabel}
            </Button>
          </Box>
        ) : null}
      </Box>
      {footer}
    </Box>
  )
}
