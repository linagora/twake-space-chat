// Local design system: a white card of the info panel holding sections
// (title above content), separated by lines, as in the mockups. Candidate for
// twake-ui.
import {
  Fragment,
  useId,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'

import {
  Box,
  Button,
  ButtonBase,
  Divider,
  Typography
} from '@linagora/twake-mui'

export interface PanelSection {
  title: string
  /** Before the title and content, in the margin (Contact info, D188). */
  icon?: ReactNode
  content: ReactNode
  /** A control beside the content (copy button). */
  action?: ReactNode
  /** A control on a line of its own under the content, at the right. */
  footer?: ReactNode
  /** The title at the start and the content at the end, on one line. */
  isInline?: boolean
}

const oneLine = {
  display: 'block',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap'
} as const

/** The white rounded surface of the panel's cards (outlined in Twake Space, D158). */
export function PanelSurface({
  children,
  isFlush = false,
  isEdgeToEdge = false,
  'data-testid': testId
}: {
  children: ReactNode
  /** Rows that bring their own margins (`ListRows`): no padding of its own. */
  isFlush?: boolean
  /** Rows whose hover fills the card, cut by its corners. */
  isEdgeToEdge?: boolean
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      data-testid={testId}
      sx={{
        mx: 2,
        px: isFlush || isEdgeToEdge ? 0 : 2,
        py: isFlush ? 1 : 0,
        overflow: isEdgeToEdge ? 'hidden' : undefined,
        borderRadius: 3,
        backgroundColor: 'background.paper',
        'html[data-embedded] &': { border: 1, borderColor: 'divider' }
      }}
    >
      {children}
    </Box>
  )
}

/** A row of the card that does something: icon, label, red when it is final. */
export function PanelAction({
  icon,
  label,
  isDanger = false,
  hint,
  trailing,
  disabled = false,
  onClick,
  'data-testid': testId
}: {
  icon: ReactNode
  label: string
  isDanger?: boolean
  /** A line under the label, in the grey of secondary text. */
  hint?: string
  /** At the end of the row (a chevron, a count). */
  trailing?: ReactNode
  disabled?: boolean
  onClick: () => void
  'data-testid'?: string
}): ReactElement {
  // With a hint the name stays the label and the hint is the description
  const labelId = useId()
  const hintId = useId()
  return (
    <ButtonBase
      aria-labelledby={hint ? labelId : undefined}
      aria-describedby={hint ? hintId : undefined}
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
      sx={{
        width: '100%',
        justifyContent: 'flex-start',
        gap: 2,
        py: 1.5,
        minHeight: 48,
        typography: 'body2',
        color: isDanger ? 'error.main' : 'text.primary',
        '& svg': { color: isDanger ? 'error.main' : 'text.secondary' }
      }}
    >
      {icon}
      {/* One line, cut by an ellipsis, whole on hover: a name from another
          client can be a paragraph (D353) */}
      <Box sx={{ flex: 1, minWidth: 0, textAlign: 'start' }}>
        <Box component="span" id={labelId} title={label} sx={oneLine}>
          {label}
        </Box>
        {hint ? (
          <Typography
            variant="caption"
            color="text.secondary"
            component="span"
            id={hintId}
            sx={{ display: 'block' }}
          >
            {hint}
          </Typography>
        ) : null}
      </Box>
      {trailing ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {trailing}
        </Box>
      ) : null}
    </ButtonBase>
  )
}

export function PanelCard({
  sections,
  children
}: {
  sections: PanelSection[]
  /** Rows after the sections (`PanelAction`), each under a line. */
  children?: ReactNode
}): ReactElement | null {
  if (sections.length === 0 && !children) return null
  return (
    <PanelSurface>
      {sections.map((section, index) => (
        <Fragment key={section.title}>
          {index > 0 ? <Divider /> : null}
          <Box sx={{ py: 1.75, display: 'flex', gap: 2 }}>
            {section.icon ? (
              <Box sx={{ color: 'text.secondary', pt: 0.25 }}>
                {section.icon}
              </Box>
            ) : null}
            <Box
              sx={{
                flex: 1,
                minWidth: 0,
                ...(section.isInline && {
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1
                })
              }}
            >
              <Typography variant="body2" color="text.secondary" component="h3">
                {section.title}
              </Typography>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1,
                  mt: section.isInline ? 0 : 0.5
                }}
              >
                <Box
                  sx={{
                    flex: 1,
                    minWidth: 0,
                    typography: 'body2',
                    overflowWrap: 'anywhere',
                    whiteSpace: 'pre-wrap'
                  }}
                >
                  {section.content}
                </Box>
                {section.action}
              </Box>
              {section.footer ? (
                <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                  {section.footer}
                </Box>
              ) : null}
            </Box>
          </Box>
        </Fragment>
      ))}
      {children}
    </PanelSurface>
  )
}

/** A long text clamped to three lines, with a « Read more » button. */
export function ClampedText({
  text,
  readMoreLabel
}: {
  text: string
  readMoreLabel: string
}): ReactElement {
  const [isOpen, setIsOpen] = useState(false)
  const isLong = text.length > 140 || text.split('\n').length > 3
  return (
    <>
      <Box
        component="span"
        data-testid="info-description"
        sx={
          isOpen || !isLong
            ? {}
            : {
                display: '-webkit-box',
                WebkitLineClamp: 3,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden'
              }
        }
      >
        {text}
      </Box>
      {isLong && !isOpen ? (
        <Button
          size="small"
          data-testid="info-read-more"
          onClick={() => {
            setIsOpen(true)
          }}
        >
          {readMoreLabel}
        </Button>
      ) : null}
    </>
  )
}

/** A title above the rows of an `isEdgeToEdge` surface. */
export function PanelTitle({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box sx={{ pt: 1.75, px: 2 }}>
      <Typography variant="body2" color="text.secondary" component="h3">
        {children}
      </Typography>
    </Box>
  )
}
