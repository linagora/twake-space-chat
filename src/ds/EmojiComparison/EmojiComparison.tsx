// Local design system: the emojis two devices show to be compared during a
// verification, large, each with its name. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

export function EmojiComparison({
  emojis
}: {
  emojis: readonly { symbol: string; name: string }[]
}): ReactElement {
  return (
    <Box
      component="ul"
      data-testid="verification-emojis"
      sx={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))',
        gap: 1.5,
        p: 0,
        m: 0,
        listStyle: 'none'
      }}
    >
      {emojis.map((emoji, index) => (
        <Box
          component="li"
          key={`${String(index)}${emoji.name}`}
          sx={{ textAlign: 'center' }}
        >
          <Box aria-hidden sx={{ fontSize: 40, lineHeight: 1.2 }}>
            {emoji.symbol}
          </Box>
          <Typography variant="caption">{emoji.name}</Typography>
        </Box>
      ))}
    </Box>
  )
}
