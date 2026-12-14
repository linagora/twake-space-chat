/** @jest-environment jsdom */
import { describeAssistantPanelContract } from '@/application/ports/contracts/AssistantPanel.contract'

import { InMemoryAssistantPanel } from './InMemoryAssistantPanel'

describe('InMemoryAssistantPanel', () => {
  describeAssistantPanelContract(() => {
    const fake = new InMemoryAssistantPanel()
    return Promise.resolve({
      port: fake,
      makeContainer: () => document.createElement('div'),
      ready: () => {
        fake.ready()
        return Promise.resolve()
      },
      insert: text => {
        fake.insert(text)
        return Promise.resolve()
      },
      closeByUser: () => {
        fake.closeByUser()
        return Promise.resolve()
      },
      fail: () => {
        fake.fail()
        return Promise.resolve()
      },
      drawnIn: () => Promise.resolve(fake.shown.at(-1)?.container ?? null)
    })
  })
})
