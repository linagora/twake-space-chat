import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import { composerArm } from '@/domain/composerArm'
import { type ComposerStyle } from '@/domain/composerStyle'

import { useChatApp } from './chatAppContext'
import { composerStyleQuery } from './queries'
import { showToast } from './toasts'
import { useI18n } from './useI18n'

export function useComposerChoice(): {
  value: ComposerStyle
  onChange: (style: ComposerStyle) => void
  save: () => void
} {
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const queryClient = useQueryClient()
  const arm = composerArm(userId)
  const [value, onChange] = useState(arm)
  const saved = useRef<ComposerStyle | null>(null)
  const save = (): void => {
    if (saved.current === value) return
    saved.current = value
    void app.notifications
      .saveComposerStyle(value, 'pointer', {
        source: 'dialog',
        viewportWidth: window.innerWidth,
        screenWidth: window.screen.width,
        preselected: arm,
        kept: value === arm
      })
      .then(result => {
        if (!result.ok)
          showToast({ message: t('composerStyle.failed'), isError: true })
        return queryClient.invalidateQueries({
          queryKey: composerStyleQuery(app, accountKey).queryKey
        })
      })
  }
  return { value, onChange, save }
}
