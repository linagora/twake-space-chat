/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { aRoom, aThread } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageThreadCard } from './MessageThreadCard'

beforeEach(() => {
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
