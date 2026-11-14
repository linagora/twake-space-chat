import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

import { InertPreview } from '@/ds/InertPreview/InertPreview'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { ReadTicks } from '@/ds/ReadTicks/ReadTicks'
import { SeenBy } from '@/ds/SeenBy/SeenBy'
import { Stack } from '@/ds/Stack/Stack'

import { PreviewMessage } from './PreviewMessage'
import { type SeenStyle } from './displayPreferences'
import { useI18n } from './useI18n'

// Made-up readers, the same in every language: only the layout is on show
const READERS = ['Alice', 'Marc', 'Sophie'] as const

/**
 * What a choice of « Read receipts under messages » looks like (D470): a
 * message of the user, read, with the ticks of the bubble and, for « Avatars »
 * or « Names », who read it under it. Real `ReadTicks` and `SeenBy`, inert.
 *
 * Used by: SeenStyleCards.
 */
export function SeenStylePreview({
  seenStyle
}: {
  seenStyle: SeenStyle
}): ReactElement {
  const { t, lang } = useI18n()
  const names = new Intl.ListFormat(lang).format(READERS)
  return (
    <InertPreview data-testid="seen-style-preview" data-seen-style={seenStyle}>
      <Stack padding={1}>
        <PreviewMessage
          isOwn
          author="Me"
          text="Lunch at noon?"
          time="12:04"
          status={
            <ReadTicks
              isRead
              label={t('chat.read')}
              data-testid="preview-ticks"
            />
          }
          footer={
            seenStyle === 'ticks' ? null : (
              <Box
                data-testid={
                  seenStyle === 'names'
                    ? 'preview-seen-names'
                    : 'preview-seen-avatars'
                }
              >
                <SeenBy
                  isEnd
                  variant={seenStyle}
                  label={t('chat.seenByNames', { names })}
                  avatars={READERS.map(name => (
                    <NameAvatar key={name} name={name} size={16} />
                  ))}
                />
              </Box>
            )
          }
        />
      </Stack>
    </InertPreview>
  )
}
