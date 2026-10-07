// Local design system: the dialog of the GIF picker (D63): a search field and
// a grid of previews, each one a button, in the look of the room list
// (FlatDialog: rounded corners, a flat grey search). Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Cross, Icon, Magnifier } from '@linagora/twake-icons'
import {
  Box,
  Button,
  ButtonBase,
  DialogTitle,
  InputAdornment,
  TextField,
  Typography
} from '@linagora/twake-mui'

import { FlatDialog } from '@/ds/FlatDialog/FlatDialog'
import { IconAction } from '@/ds/IconAction/IconAction'

export interface GifPickerItem {
  id: string
  /** A URL an <img> may load (blob:), null while loading or if it failed. */
  previewUrl: string | null
  /** Its title, the text of the image. */
  label: string
}

export interface GifPickerProps {
  title: string
  closeLabel: string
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
  onClose: () => void
}

export function GifPicker({
  title,
  closeLabel,
  searchPlaceholder,
  query,
  onQueryChange,
  gifs,
  isLoading,
  message,
  loadMoreLabel,
  onLoadMore,
  onPick,
  onClose
}: GifPickerProps): ReactElement {
  return (
    <FlatDialog
      open
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="gif-title"
      data-testid="gif-dialog"
    >
      <Box sx={{ display: 'flex', alignItems: 'center', pr: 1.5 }}>
        <DialogTitle id="gif-title" sx={{ flex: 1 }}>
          {title}
        </DialogTitle>
        <IconAction
          label={closeLabel}
          data-testid="gif-close"
          onClick={onClose}
        >
          <Icon icon={Cross} />
        </IconAction>
      </Box>
      <Box sx={{ px: 3, pb: 3, display: 'flex', flexDirection: 'column' }}>
        <TextField
          autoFocus
          size="small"
          type="search"
          placeholder={searchPlaceholder}
          value={query}
          onChange={event => {
            onQueryChange(event.target.value)
          }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <Icon icon={Magnifier} size={18} aria-hidden />
                </InputAdornment>
              )
            },
            htmlInput: {
              'aria-label': searchPlaceholder,
              'data-testid': 'gif-search',
              maxLength: 100
            }
          }}
          sx={{ mb: 2 }}
        />
        {message && !isLoading ? (
          <Typography
            variant="body2"
            color="text.secondary"
            data-testid="gif-message"
          >
            {message}
          </Typography>
        ) : null}
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
            gap: 1,
            maxHeight: '50vh',
            overflowY: 'auto'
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
          <Button
            onClick={onLoadMore}
            disabled={isLoading}
            data-testid="gif-more"
            sx={{ mt: 2, alignSelf: 'center' }}
          >
            {loadMoreLabel}
          </Button>
        ) : null}
      </Box>
    </FlatDialog>
  )
}
