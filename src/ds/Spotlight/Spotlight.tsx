// Local design system: a large dialog with a big search field on top, the
// results below in sections and the keys at the bottom, as Spotlight on a
// Mac. Candidate for twake-ui.
import {
  useId,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type Ref
} from 'react'

import {
  Box,
  Dialog,
  InputBase,
  Typography,
  useTheme
} from '@linagora/twake-mui'

import { SearchIcon } from '../icons'

export function Spotlight({
  'data-testid': testId,
  label,
  emoji = '🐈',
  placeholder,
  value,
  onChange,
  onKeyDown,
  inputRef,
  inputProps,
  hints,
  onClose,
  children
}: {
  /** Static, on the root of the dialog: what `dialog_left` names it after. */
  'data-testid': string
  /** The name of the dialog and of its field. */
  label: string
  /** Before the title: the ginger cat of Spotchat by default. */
  emoji?: string
  placeholder: string
  value: string
  onChange: (value: string) => void
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void
  inputRef: Ref<HTMLInputElement>
  /** The combobox attributes of the field (`aria-controls`…). */
  inputProps: InputHTMLAttributes<HTMLInputElement> & Record<string, unknown>
  /** The keys at the bottom: « ↑↓ », « Move »… */
  hints: readonly { keys: string; label: string }[]
  onClose: () => void
  children: ReactNode
}): ReactElement {
  const theme = useTheme()
  // CSS variables: the colours follow the light or dark scheme
  const palette = theme.vars.palette
  const titleId = useId()
  return (
    <Dialog
      open
      size="medium"
      // Opened from the keyboard many times a day: no fade of the card or
      // of the page behind it (D633)
      transitionDuration={0}
      aria-labelledby={titleId}
      data-testid={testId}
      onClose={onClose}
      slotProps={{
        paper: {
          sx: {
            // Same height whatever the number of results: the field never
            // jumps; high on the screen, as Spotlight
            height: 'min(70vh, 640px)',
            alignSelf: 'flex-start',
            mt: '12vh',
            borderRadius: '16px',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column'
          }
        }
      }}
    >
      <Typography
        id={titleId}
        component="h2"
        variant="h6"
        sx={{ px: 2.5, pt: 2, display: 'flex', alignItems: 'center', gap: 1 }}
      >
        {/* The ginger cat of Apple: the mascot of Spotchat */}
        <span aria-hidden>{emoji}</span>
        {label}
      </Typography>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
          px: 2.5,
          py: 2,
          borderBottom: 1,
          borderColor: 'divider',
          color: 'text.secondary'
        }}
      >
        <SearchIcon aria-hidden width={24} height={24} fill="currentColor" />
        <InputBase
          inputRef={inputRef}
          data-testid="spotlight-input"
          fullWidth
          autoComplete="off"
          placeholder={placeholder}
          value={value}
          inputProps={{ 'aria-label': label, ...inputProps }}
          sx={{ fontSize: 20, color: palette.text.primary }}
          onChange={event => {
            onChange(event.target.value)
          }}
          onKeyDown={onKeyDown}
        />
      </Box>
      <Box sx={{ flex: 1, overflowY: 'auto', py: 1 }}>{children}</Box>
      <Box
        aria-hidden
        sx={{
          display: 'flex',
          gap: 2,
          px: 2.5,
          py: 1,
          borderTop: 1,
          borderColor: 'divider',
          backgroundColor: palette.background.default
        }}
      >
        {hints.map(hint => (
          <Typography
            key={hint.keys}
            variant="caption"
            color="text.secondary"
            sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}
          >
            <Box
              component="kbd"
              sx={{
                px: 0.75,
                borderRadius: '6px',
                border: 1,
                borderColor: 'divider',
                backgroundColor: palette.background.paper,
                fontFamily: 'inherit'
              }}
            >
              {hint.keys}
            </Box>
            {hint.label}
          </Typography>
        ))}
      </Box>
    </Dialog>
  )
}

/** A group of results under a small title (« Your conversations »). */
export function SpotlightSection({
  title,
  'data-testid': testId,
  children
}: {
  title: string
  'data-testid'?: string
  children: ReactNode
}): ReactElement {
  const titleId = useId()
  return (
    <Box
      component="ul"
      role="group"
      aria-labelledby={titleId}
      data-testid={testId}
      sx={{ m: 0, p: 0, mb: 1 }}
    >
      <Typography
        id={titleId}
        component="li"
        role="presentation"
        variant="caption"
        color="text.secondary"
        sx={{
          listStyle: 'none',
          display: 'block',
          px: 2.5,
          pt: 1,
          pb: 0.5,
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.04em'
        }}
      >
        {title}
      </Typography>
      {children}
    </Box>
  )
}
