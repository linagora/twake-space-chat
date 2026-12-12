import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type ReactElement, type ReactNode } from 'react'

import { PhotoButton } from '@/ds/ImageViewer/PhotoButton'

import { useChatApp } from './chatAppContext'
import { AvatarImageViewer } from './lazyPanels'
import { reportStreamImageFailure } from './mediaWorker'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'
import { useMediaUrl } from './useMediaUrl'

const PREVIEW_SIZE = 1600

/** Opens a room or profile avatar without replacing the panel that owns it. */
export function AvatarPreview({
  name,
  avatarUrl,
  children
}: {
  name: string
  avatarUrl: string
  children: ReactNode
}): ReactElement {
  const { t } = useI18n()
  const { accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const trigger = useRef<HTMLButtonElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  const previewKey = chatKeys.mediaUrl(
    accountKey,
    avatarUrl,
    PREVIEW_SIZE,
    'scale'
  )
  const photo = useMediaUrl(isOpen ? avatarUrl : null, PREVIEW_SIZE, 'scale', {
    includePending: true
  })

  return (
    <>
      <PhotoButton
        ref={trigger}
        label={t('info.photoLarge')}
        onClick={() => {
          trigger.current?.focus({ preventScroll: true })
          // A failed download is cached as null. Retry it on the next open.
          if (queryClient.getQueryData(previewKey) === null) {
            queryClient.removeQueries({ queryKey: previewKey, exact: true })
          }
          setIsOpen(true)
        }}
      >
        {children}
      </PhotoButton>
      {isOpen ? (
        <AvatarImageViewer
          variant="avatar"
          src={photo}
          alt={name}
          title={t('info.photoLarge')}
          closeLabel={t('common.close')}
          loadingLabel={t('common.loading')}
          failedLabel={t('errors.unknown')}
          onImageError={src => {
            if (src.startsWith('blob:')) {
              if (queryClient.getQueryData(previewKey) === src) {
                // Keep the failure until reopen. Replacing the value skips
                // the normal URL cleanup when a query is removed.
                queryClient.setQueryData(previewKey, null)
                URL.revokeObjectURL(src)
              }
            } else {
              reportStreamImageFailure(src)
            }
          }}
          returnFocusTo={trigger}
          onClose={() => {
            setIsOpen(false)
          }}
        />
      ) : null}
    </>
  )
}
