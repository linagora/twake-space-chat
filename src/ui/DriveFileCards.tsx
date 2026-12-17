import { type ReactElement } from 'react'

import { driveShareLinksOf } from '@/domain/driveShare'

import { useChatApp } from './chatAppContext'
import { DriveFileCardOf } from './lazyPanels'

export function DriveFileCards({
  text
}: {
  text: string
}): ReactElement | null {
  const { app, twakeDriveUrl } = useChatApp()
  if (!app.driveShareReader || !twakeDriveUrl) return null
  return (
    <>
      {driveShareLinksOf(text, twakeDriveUrl).map(link => (
        <DriveFileCardOf
          key={`${link.stackUrl} ${link.sharecode}`}
          link={link}
        />
      ))}
    </>
  )
}
