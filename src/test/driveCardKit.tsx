// Shared by the specs of the card of a Twake Drive share under a message: the
// message that links a share, rendered with the fake of Drive.
import { act, screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type SupportedLanguage } from '@/app/languages'
import { type DriveShareSummary } from '@/application/ports/DriveShareReader'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDriveShareReader } from '@/test/fakes/InMemoryDriveShareReader'
import { renderInChatApp } from '@/test/renderInChatApp'
import { MessageItem } from '@/ui/MessageItem'

export const ROOM = '!r'
/** The template of `TWAKE_DRIVE_URL`: its domain is `twake.test`. */
export const DRIVE_TEMPLATE = 'https://{workplaceFqdn.localpart}.twake.test'
export const STACK = 'https://alice.twake.test'
export const linkOf = (sharecode: string, path = 'public'): string =>
  `https://alice-drive.twake.test/${path}?sharecode=${sharecode}`

export const FILE: DriveShareSummary = {
  name: 'report.zip',
  isFolder: false,
  mime: 'application/x-zip-compressed',
  size: 5903137
}
export const FOLDER: DriveShareSummary = {
  name: 'Photos',
  isFolder: true,
  mime: null,
  size: null
}

export interface Seed {
  text?: string
  shares?: Record<string, DriveShareSummary>
  /** The template of Drive; null: none. */
  driveUrl?: string | null
  encrypted?: boolean
  lang?: SupportedLanguage
  /** null: no reader (no Drive configured). */
  reader?: InMemoryDriveShareReader | null
  messages?: Message[]
}

export function renderMessage({
  text = `Please look at ${linkOf('FILE')}`,
  shares = { [`${STACK} FILE`]: FILE },
  driveUrl = DRIVE_TEMPLATE,
  encrypted = false,
  lang = 'en',
  reader = new InMemoryDriveShareReader(shares),
  messages
}: Seed = {}): {
  reader: InMemoryDriveShareReader | null
  repository: InMemoryChatRepository
} {
  const shown = messages ?? [aMessage({ id: '$m', senderName: 'Bob', text })]
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, isEncrypted: encrypted })],
    messages: { [ROOM]: shown }
  })
  // What the homeserver says of a Drive page: a screenshot, had it been asked
  for (const code of ['FILE', 'DIR', 'A', 'B', 'C', 'D'])
    for (const path of ['public', 'preview'])
      repository.linkPreviews.set(linkOf(code, path), {
        title: 'Twake Drive',
        description: null,
        siteName: null,
        imageMxc: null,
        imageWidth: null,
        imageHeight: null
      })
  renderInChatApp(
    <I18nProvider lang={lang}>
      {shown.map(message => (
        <MessageItem
          key={message.id}
          roomId={ROOM}
          message={message}
          isFirstOfGroup
          isLastOfGroup
        />
      ))}
    </I18nProvider>,
    repository,
    undefined,
    { twakeDriveUrl: driveUrl },
    reader ? { driveShareReader: reader } : {}
  )
  return { reader, repository }
}

export const cards = (): HTMLElement[] =>
  screen.queryAllByTestId('drive-file-card')
export const card = (): Promise<HTMLElement> =>
  screen.findByTestId('drive-file-card')
export const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50))
  })
