import { useState, type ReactElement } from 'react'

import { Button, Popover } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'

import { EmojiPickerPanel } from './lazyPanels'
import { useI18n } from './useI18n'

/**
 * The button left of the field of the status: it shows the emoji of the
 * status (a smiley while there is none) and opens the emoji picker in a
 * popover, with a « No emoji » button while one is set. The popover is local
 * UI state: an anchor element kept with `useState`.
 *
 * Used by: StatusDialog.
 */
export function StatusEmojiPicker({
  emoji,
  onChange
}: {
  emoji: string | null
  onChange: (emoji: string | null) => void
}): ReactElement {
  const { t } = useI18n()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  return (
    <>
      <IconAction
        label={t('status.emoji')}
        data-testid="status-emoji"
        onClick={event => {
          setAnchor(event.currentTarget)
        }}
      >
        <span aria-hidden>{emoji ?? '🙂'}</span>
      </IconAction>
      <Popover
        anchorEl={anchor}
        open={anchor !== null}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        onClose={() => {
          setAnchor(null)
        }}
      >
        <EmojiPickerPanel
          label={t('status.emoji')}
          labelFor={each => each}
          footer={
            emoji ? (
              <Button
                size="small"
                data-testid="status-emoji-remove"
                onClick={() => {
                  onChange(null)
                  setAnchor(null)
                }}
              >
                {t('status.noEmoji')}
              </Button>
            ) : null
          }
          onPick={each => {
            onChange(each)
            setAnchor(null)
          }}
        />
      </Popover>
    </>
  )
}
