// Local design system: a white card of the info panel holding sections
// (title above content), separated by lines, as in the mockups. Candidate for
// twake-ui.
import { Fragment, useState, type ReactElement, type ReactNode } from 'react'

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
}

/** The white rounded surface of the panel's cards (outlined in Twake Space, D158). */
export function PanelSurface({
  children,
  'data-testid': testId
}: {
  children: ReactNode
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      data-testid={testId}
      sx={{
        mx: 2,
        px: 2,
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
  disabled = false,
  onClick,
  'data-testid': testId
}: {
  icon: ReactNode
  label: string
  isDanger?: boolean
  disabled?: boolean
  onClick: () => void
  'data-testid'?: string
}): ReactElement {
  return (
    <ButtonBase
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
      {label}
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
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="body2" color="text.secondary" component="h3">
                {section.title}
              </Typography>
              <Box
                sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}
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

/** The count after the label of a tab (« Media 3 »). */
export function CountBadge({ count }: { count: number }): ReactElement {
  return (
    <Box
      component="span"
      sx={{
        ml: 1,
        px: 0.75,
        borderRadius: 1,
        typography: 'caption',
        backgroundColor: 'action.selected'
      }}
    >
      {count}
    </Box>
  )
}

/** A title above a list inside the white surface. */
export function PanelTitle({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box sx={{ pt: 1.75 }}>
      <Typography variant="body2" color="text.secondary" component="h3">
        {children}
      </Typography>
    </Box>
  )
}
