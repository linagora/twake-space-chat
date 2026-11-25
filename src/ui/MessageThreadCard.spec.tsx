/** @jest-environment jsdom */
// The « comments » row of a thread under its root (D3, D800). Its count, its
// faces, the unread announced, its name kept to the count once all is read
// and the press that opens the thread are specified through MessageItem
// (MessageItem.threadRow.spec.tsx) and under the call card
// (MessageItem.callCard.spec.tsx). What is left here: one unread reply is
// said in the singular.
import { screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { aRoom, aThread } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageThreadCard } from './MessageThreadCard'

beforeEach(() => {
  // jsdom has no matchMedia, nor blob URLs
  stubMediaBrowser()
})

describe('the comments row of a thread under its root', () => {
  it('says « 1 unread message » for a single unread reply', async () => {
    renderInChatApp(
      <I18nProvider lang="en">
        <MessageThreadCard
          thread={aThread({
            replyCount: 3,
            unread: { unreadCount: 1, mentionCount: 0 }
          })}
          onOpenThread={jest.fn()}
        />
      </I18nProvider>,
      new InMemoryChatRepository({ rooms: [aRoom()] })
    )

    expect(
      await screen.findByRole('button', {
        name: /^3 comments\b.*\b1 unread message$/
      })
    ).toBeTruthy()
  })
})
