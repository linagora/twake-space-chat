import { type ReactElement } from 'react'

import { driveShareLinksOf } from '@/domain/driveShare'

import { useChatApp } from './chatAppContext'
import { DriveFileCardOf } from './lazyPanels'

/**
 * The cards of the Twake Drive shares a text links to, under the text, three
 * at most. Nothing without the address of Drive or a reader of it. An
 * encrypted room shows them too: the link is for the reader's browser and
 * Drive alone, the homeserver is asked nothing (D211).
 *
 * Used by: MessageItem.
 */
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
