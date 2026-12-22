import { type ReactElement, type ReactNode } from 'react'

import { Box, Button, ButtonBase, Typography } from '@linagora/twake-mui'

import { PICKER_SIZE } from '../EmojiPicker/PickerPlaceholder'
import { SearchField } from '../SearchField/SearchField'

interface GifPickerItem {
  id: string
  previewUrl: string | null
  label: string
}

export interface GifPickerProps {
  label: string
  searchPlaceholder: string
  query: string
  onQueryChange: (query: string) => void
  gifs: readonly GifPickerItem[]
  isLoading: boolean
  message: string | null
  loadMoreLabel: string
  onLoadMore: (() => void) | null
  onPick: (id: string) => void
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
