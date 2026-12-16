import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import { composerArm } from '@/domain/composerArm'
import { type ComposerStyle } from '@/domain/composerStyle'

import { useChatApp } from './chatAppContext'
import { composerStyleQuery } from './queries'
import { showToast } from './toasts'
import { useI18n } from './useI18n'

/**
 * The message field step of the first-run dialog (Dxxx). Cards start on the arm
 * of the account (`composerArm`), a click only changes `value`, and `save`
 * writes it when the user leaves the step, unless it is the style already
 * saved by this dialog (a Back and Next with no change), telling whether it is still the
 * arm (`kept`). A refused save shows the toast and the dialog goes on.
 *
 * Used by: PersonalizeDialog.
 */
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
  // Last style saved by this dialog; a ref, since it never changes what is drawn
  const saved = useRef<ComposerStyle | null>(null)
  const save = (): void => {
    if (saved.current === value) return
    saved.current = value
    void app.notifications
      .saveComposerStyle(value, 'pointer', {
        source: 'dialog',
        // Read now: the window may have been resized since the dialog opened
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
