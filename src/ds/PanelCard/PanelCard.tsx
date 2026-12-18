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
  icon?: ReactNode
  content: ReactNode
  action?: ReactNode
  footer?: ReactNode
  isInline?: boolean
}

const oneLine = {
  display: 'block',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap'
} as const

export function PanelSurface({
  children,
  isFlush = false,
  isEdgeToEdge = false,
  'data-testid': testId
}: {
  children: ReactNode
  isFlush?: boolean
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
  hint?: string
  trailing?: ReactNode
  disabled?: boolean
  onClick: () => void
  'data-testid'?: string
}): ReactElement {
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
