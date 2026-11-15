import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

import { MessageBubble } from '@/ds/MessageBubble/MessageBubble'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'

/**
 * One made-up message of a preview, drawn by the real bubble of the app.
 * Its wrapper says whose it is and on which side it stands, for the tests
 * and for nothing else. Inert once inside an `InertPreview`.
 *
 * Used by: SeenStylePreview, BubbleAlignPreview.
 */
export function PreviewMessage({
  isOwn,
  isAllLeft = false,
  author,
  text,
  time,
  status,
  footer
}: {
  isOwn: boolean
  isAllLeft?: boolean
  author: string
  text: string
  time: string
  status?: ReactNode
  footer?: ReactNode
}): ReactElement {
  return (
    <Box
      data-testid="preview-message"
      data-own={String(isOwn)}
      data-align={isOwn && !isAllLeft ? 'end' : 'start'}
    >
      <MessageBubble
        isOwn={isOwn}
        isAllLeft={isAllLeft}
        author={author}
        content={text}
        time={time}
        status={status}
        footer={footer}
        isFirstOfGroup
        isLastOfGroup
        avatar={<NameAvatar name={author} size={32} />}
      />
    </Box>
  )
}
