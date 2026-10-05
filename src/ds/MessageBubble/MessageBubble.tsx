// Local design system: a chat bubble. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import {
  alpha,
  Avatar,
  Box,
  getInitials,
  nameToColor,
  Typography,
  useTheme
} from '@linagora/twake-mui'

export interface MessageBubbleProps {
  isOwn: boolean
  /** Shown above the text of the messages of others. */
  author: string
  text: string
  time: string
  /** Read tick or any status, after the time. */
  status?: ReactNode
  /** Attachment, thread card... under the text. */
  children?: ReactNode
  'data-testid'?: string
}

export function MessageBubble({
  isOwn,
  author,
  text,
  time,
  status,
  children,
  'data-testid': testId
}: MessageBubbleProps): ReactElement {
  const theme = useTheme()
  const background = isOwn
    ? alpha(theme.palette.primary.main, 0.18)
    : theme.palette.action.hover

  return (
    <Box
      data-testid={testId}
      sx={{
        display: 'flex',
        gap: 1,
        alignItems: 'flex-end',
        flexDirection: isOwn ? 'row-reverse' : 'row',
        px: 2,
        py: 0.5
      }}
    >
      {isOwn ? null : (
        <Avatar size="s" color={nameToColor(author)}>
          {getInitials(author, '')}
        </Avatar>
      )}
      <Box
        sx={{
          maxWidth: '70%',
          px: 1.5,
          py: 1,
          borderRadius: 3,
          backgroundColor: background
        }}
      >
        {isOwn ? null : (
          <Typography variant="caption" color="primary" component="div">
            {author}
          </Typography>
        )}
        {text ? (
          <Typography
            variant="body1"
            sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
          >
            {text}
          </Typography>
        ) : null}
        {children}
        <Typography
          variant="caption"
          color="text.secondary"
          component="div"
          sx={{ textAlign: 'right' }}
        >
          {time} {status}
        </Typography>
      </Box>
    </Box>
  )
}
