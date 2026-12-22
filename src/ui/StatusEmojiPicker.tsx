import { useState, type ReactElement } from 'react'

import { Button, Popover } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'

import { EmojiPickerPanel } from './lazyPanels'
import { useI18n } from './useI18n'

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
