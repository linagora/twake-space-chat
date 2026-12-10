import { useRef, useState, type ReactElement, type ReactNode } from 'react'

import { PhotoButton } from '@/ds/ImageViewer/PhotoButton'

import { AvatarImageViewer } from './lazyPanels'
import { reportStreamImageFailure } from './mediaWorker'
import { useI18n } from './useI18n'
import { useMediaUrl } from './useMediaUrl'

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
  const trigger = useRef<HTMLButtonElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  const photo = useMediaUrl(isOpen ? avatarUrl : null, 1600, 'scale', {
    includePending: true
  })

  return (
    <>
      <PhotoButton
        ref={trigger}
        label={t('info.photoLarge')}
        onClick={() => {
          trigger.current?.focus({ preventScroll: true })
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
          onImageError={reportStreamImageFailure}
          returnFocusTo={trigger}
          onClose={() => {
            setIsOpen(false)
          }}
        />
      ) : null}
    </>
  )
}
