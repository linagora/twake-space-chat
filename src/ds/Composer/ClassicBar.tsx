// The classic composer (D564, D53, D506): the formats bar over the text with
// the Scribe chip at its left, the Scribe as an icon beside the text on a
// phone. The row of tools of the new layout is `ComposerBar`; the logic (the
// formats, the Scribe, the link) is `useFormatting`, the same for both.
import { useId, type ReactElement, type ReactNode } from 'react'

import { Assistant, Icon } from '@linagora/twake-icons'
import {
  Box,
  ButtonBase,
  CircularProgress,
  useMediaQuery,
  useTheme
} from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'

import { EASE_OUT } from '../motion'
import {
  FormatToolbar,
  type FormattingLabels,
  type ScribeProps
} from './FormatToolbar'
import { SCRIBE_ITEM, ScribeOptions, keepFocus } from './ScribeBar'
import { type Formatting } from './useFormatting'

/** The Scribe, the formats and what they need to know of the composer. */
interface ClassicProps {
  labels: FormattingLabels
  scribe?: ScribeProps
  formats: Formatting
  disabled: boolean
  /** No text to rewrite: the Scribe waits. */
  isTextEmpty: boolean
  /** The eye of the Markdown preview, at the end of the formats. */
  preview?: ReactNode
}

/** The chip « Scribe »; opened, its options follow it and the formats fold. */
function ScribeChip({
  scribe,
  formats,
  disabled,
  isTextEmpty
}: Omit<ClassicProps, 'labels'> & { scribe: ScribeProps }): ReactElement {
  const theme = useTheme()
  const isOpen = formats.tool === 'scribe'
  // Not `formats.id`: the formats bar, folded but mounted, holds that one
  const optionsId = useId()
  return (
    <Box
      aria-busy={formats.isScribeBusy}
      sx={{
        display: 'flex',
        alignItems: 'center',
        // One line, always; closed, the chip keeps its width and the formats
        // wrap beside it
        flexWrap: 'nowrap',
        minWidth: 0,
        flexShrink: isOpen ? 1 : 0,
        gap: 0.25,
        borderRadius: '16px',
        p: '2px',
        backgroundColor: isOpen
          ? theme.alpha(theme.vars.palette.primary.main, 0.08)
          : undefined
      }}
    >
      <ButtonBase
        aria-expanded={isOpen}
        aria-controls={isOpen ? optionsId : undefined}
        data-testid="scribe-toggle"
        onMouseDown={keepFocus}
        onClick={formats.toggleScribe}
        sx={{
          ...SCRIBE_ITEM,
          height: 28,
          border: 1,
          borderColor: 'divider',
          color: 'primary.main'
        }}
      >
        {formats.isScribeBusy ? (
          // As wide as the icon (16 px): the chip keeps its width
          <CircularProgress
            size={14}
            sx={{ m: '1px' }}
            data-testid="scribe-busy"
          />
        ) : (
          <Icon icon={Assistant} size={16} />
        )}
        {scribe.label}
      </ButtonBase>
      {isOpen ? (
        <Box sx={{ minWidth: 0, overflowX: 'auto', scrollbarWidth: 'none' }}>
          <ScribeOptions
            {...scribe}
            id={optionsId}
            disabled={disabled || isTextEmpty}
            isBusy={formats.isScribeBusy}
            onPick={formats.pickScribe}
          />
        </Box>
      ) : null}
    </Box>
  )
}

/**
 * The formats: they fold to the left behind the Scribe (slide and fade out)
 * and leave the tab order and the accessibility tree.
 */
function FoldingFormats({
  isFolded,
  labels,
  formats,
  disabled
}: Pick<ClassicProps, 'labels' | 'formats' | 'disabled'> & {
  isFolded: boolean
}): ReactElement {
  return (
    <Box
      // The formats fold to the left behind the Scribe: they slide and
      // fade out, and leave the tab order and the accessibility tree. Their
      // column changes width at once: grown back over 200 ms, the formats
      // wrapped one per line and the composer jumped (D506)
      inert={isFolded}
      sx={{
        display: 'grid',
        gridTemplateColumns: isFolded ? '0fr' : '1fr',
        flex: isFolded ? '0 0 auto' : '1 1 auto',
        minWidth: 0,
        opacity: isFolded ? 0 : 1,
        transform: isFolded ? 'translateX(-16px)' : 'none',
        visibility: isFolded ? 'hidden' : 'visible',
        transition: `opacity 200ms ${EASE_OUT}, transform 200ms ${EASE_OUT}, visibility 0s linear ${isFolded ? '200ms' : '0s'}`
      }}
    >
      <FormatToolbar
        layout="classic"
        labels={labels}
        formatting={formats}
        disabled={disabled}
        rootSx={{
          display: 'flex',
          // Wrap in a narrow column (beside a call), never widen it
          flexWrap: isFolded ? 'nowrap' : 'wrap',
          alignItems: 'center',
          gap: 0.25,
          minWidth: 0,
          // Clipped only while folded: the focus rings show
          overflow: isFolded ? 'hidden' : 'visible'
        }}
      />
    </Box>
  )
}

/** What the Scribe offers on a phone, over the text, once opened. */
function PhoneScribeOptions({
  scribe,
  formats,
  disabled,
  isTextEmpty
}: Omit<ClassicProps, 'labels'> & { scribe: ScribeProps }): ReactElement {
  return (
    <Box
      data-testid="scribe"
      aria-busy={formats.isScribeBusy}
      sx={{
        display: 'flex',
        px: 1,
        py: '3px',
        borderBottom: 1,
        borderColor: 'divider'
      }}
    >
      <ScribeOptions
        {...scribe}
        id={formats.id}
        disabled={disabled || isTextEmpty}
        isBusy={formats.isScribeBusy}
        onPick={formats.pickScribe}
      />
    </Box>
  )
}

/**
 * The bar over the text: the Scribe chip, then the formats, which fold away to
 * its left while the Scribe is open (they leave the tab order too). On a
 * phone: only the Scribe options, once opened from the icon beside the text.
 *
 * Used by: Composer (classic).
 */
export function ClassicToolbar(props: ClassicProps): ReactElement | null {
  const theme = useTheme()
  const isPhone = useMediaQuery(theme.breakpoints.down('md'))
  const { labels, scribe, formats, disabled } = props
  const isScribeOpen = formats.tool === 'scribe'
  if (isPhone)
    return scribe && isScribeOpen ? (
      <PhoneScribeOptions {...props} scribe={scribe} />
    ) : null
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        px: 1,
        py: '3px',
        borderBottom: 1,
        borderColor: 'divider'
      }}
    >
      {scribe ? <ScribeChip {...props} scribe={scribe} /> : null}
      <FoldingFormats
        isFolded={isScribeOpen}
        labels={labels}
        formats={formats}
        disabled={disabled}
      />
      {/* After the formats, out of their toolbar: not a format itself */}
      {props.preview}
    </Box>
  )
}

/**
 * The Scribe on a phone: an icon beside the text (D564); its options show
 * over the text, in `ClassicToolbar`.
 *
 * Used by: Composer (classic).
 */
export function ClassicScribeIcon({
  scribe,
  formats
}: {
  scribe: ScribeProps
  formats: Formatting
}): ReactElement | null {
  const theme = useTheme()
  const isPhone = useMediaQuery(theme.breakpoints.down('md'))
  if (!isPhone) return null
  const isOpen = formats.tool === 'scribe'
  return (
    <IconAction
      size="small"
      label={scribe.label}
      aria-expanded={isOpen}
      aria-controls={isOpen ? formats.id : undefined}
      data-testid="scribe-toggle"
      onMouseDown={keepFocus}
      onClick={formats.toggleScribe}
      sx={{ color: 'primary.main' }}
    >
      {formats.isScribeBusy ? (
        <CircularProgress size={20} data-testid="scribe-busy" />
      ) : (
        <Icon icon={Assistant} size={24} />
      )}
    </IconAction>
  )
}
