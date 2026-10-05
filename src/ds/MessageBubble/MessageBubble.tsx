// Local design system: a chat bubble, as in the Twake Space mockups: grey
// for others with their name and avatar on the first message of a group,
// light blue for the user. Candidate for twake-ui.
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
  author: string
  text: string
  time: string
  /** Read tick or any status, after the time. */
  status?: ReactNode
  /** First message of a run by the same author: shows name and avatar. */
  isFirstOfGroup?: boolean
  /** Attachment, thread card... under the text. */
  children?: ReactNode
  'data-testid'?: string
}

const AVATAR_SIZE = 32

export function MessageBubble({
  isOwn,
  author,
  text,
  time,
  status,
  isFirstOfGroup = true,
  children,
  'data-testid': testId
}: MessageBubbleProps): ReactElement {
  const theme = useTheme()
  const showsAuthor = !isOwn && isFirstOfGroup

  return (
    <Box
      data-testid={testId}
      sx={{
        display: 'flex',
        gap: 1,
        alignItems: 'flex-end',
        flexDirection: isOwn ? 'row-reverse' : 'row',
        px: 2,
        pt: isFirstOfGroup ? 1 : 0.25
      }}
    >
      {isOwn ? null : showsAuthor ? (
        <Avatar size={AVATAR_SIZE} color={nameToColor(author)}>
          {getInitials(author, '')}
        </Avatar>
      ) : (
        <Box sx={{ width: AVATAR_SIZE, flexShrink: 0 }} />
      )}
      <Box
        sx={{
          maxWidth: 'min(70%, 640px)',
          px: 1.5,
          py: 0.75,
          borderRadius: 4,
          backgroundColor: isOwn
            ? alpha(theme.palette.primary.main, 0.14)
            : theme.palette.action.hover
        }}
      >
        {showsAuthor ? (
          <Typography
            variant="caption"
            color="primary"
            component="div"
            sx={{ fontWeight: 600 }}
          >
            {author}
          </Typography>
        ) : null}
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'flex-end',
            columnGap: 1
          }}
        >
          {text ? (
            <Typography
              variant="body2"
              component="div"
              sx={{
                whiteSpace: 'pre-wrap',
                overflowWrap: 'anywhere',
                flex: '1 1 auto'
              }}
            >
              {text}
            </Typography>
          ) : null}
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{
              ml: 'auto',
              fontSize: 11,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.25
            }}
          >
            {time}
            {status}
          </Typography>
        </Box>
        {children}
      </Box>
    </Box>
  )
}
