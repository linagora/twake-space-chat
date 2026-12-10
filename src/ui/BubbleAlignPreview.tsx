import { type ReactElement } from 'react'

import { InertPreview } from '@/ds/InertPreview/InertPreview'
import { Stack } from '@/ds/Stack/Stack'

import { PreviewMessage } from './PreviewMessage'
import { type BubbleAlign } from './displayPreferences'

/**
 * What a choice of « Messages » looks like: a message of someone else and one
 * of the user, the second on the right or on the left too. Real bubbles on
 * made-up text, inert.
 *
 * Used by: BubbleAlignCards.
 */
export function BubbleAlignPreview({
  align
}: {
  align: BubbleAlign
}): ReactElement {
  const isAllLeft = align === 'left'
  return (
    <InertPreview data-testid="align-preview" data-bubble-align={align}>
      <Stack padding={1}>
        <PreviewMessage
          isOwn={false}
          isAllLeft={isAllLeft}
          author="Alice"
          text="Are we on for lunch?"
          time="12:02"
        />
        <PreviewMessage
          isOwn
          isAllLeft={isAllLeft}
          author="Me"
          text="Yes, see you at noon"
          time="12:04"
        />
      </Stack>
    </InertPreview>
  )
}
