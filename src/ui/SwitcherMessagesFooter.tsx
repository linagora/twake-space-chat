import { type ReactElement } from 'react'

import { Typography } from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { ShowMore } from './ShowMore'
import { type useAllMessagesSearch } from './useAllMessagesSearch'
import { useFocusAfterMore } from './useFocusAfterMore'
import { useI18n } from './useI18n'

// Beside the listbox, never inside it: a listbox holds options only
export function SwitcherMessagesFooter({
  found,
  onExhausted
}: {
  found: ReturnType<typeof useAllMessagesSearch>
  onExhausted: () => void
}): ReactElement {
  const { t } = useI18n()
  // The options of a combobox take no focus: it goes back to its input
  const markMore = useFocusAfterMore(
    found.shown.length,
    found.hasMore,
    onExhausted
  )
  return (
    <>
      {found.hasMore ? (
        <ShowMore
          data-testid="switcher-more"
          paddingX={0.5}
          hasFailed={found.hasFailed}
          onClick={() => {
            markMore()
            void found.showMore()
          }}
        />
      ) : null}
      {found.isIncomplete ? (
        <Stack paddingX={2.5} data-testid="switcher-incomplete">
          <Typography variant="caption" color="text.secondary" role="status">
            {t('info.searchPartial')}
          </Typography>
        </Stack>
      ) : null}
    </>
  )
}
