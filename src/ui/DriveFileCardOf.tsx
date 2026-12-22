import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import {
  type DriveShareLink,
  fileFamilyOf,
  fileTypeLabel
} from '@/domain/driveShare'
import { DriveFileCard } from '@/ds/DriveFileCard/DriveFileCard'

import { useChatApp } from './chatAppContext'
import { formatFileSize } from './format'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

const STALE_MS = 60_000

export function DriveFileCardOf({
  link
}: {
  link: DriveShareLink
}): ReactElement | null {
  const { app, accountKey } = useChatApp()
  const { t, lang } = useI18n()
  const { stackUrl, sharecode } = link
  const { data: share } = useQuery({
    queryKey: chatKeys.driveShare(accountKey, stackUrl, sharecode),
    queryFn: async () =>
      (await app.driveShareReader?.readShare({ stackUrl, sharecode })) ?? null,
    staleTime: STALE_MS,
    retry: false
  })
  if (!share) return null
  const detail = share.isFolder
    ? t('driveCard.folder')
    : [
        fileTypeLabel(share.name),
        share.size === null ? null : formatFileSize(share.size, lang)
      ]
        .filter(part => part !== null)
        .join(' · ')
  return (
    <DriveFileCard
      href={link.href}
      name={share.name}
      isFolder={share.isFolder}
      detail={detail}
      siteLabel={t('driveCard.site')}
      openLabel={t('driveCard.open')}
      family={fileFamilyOf(share.mime, share.name)}
    />
  )
}
