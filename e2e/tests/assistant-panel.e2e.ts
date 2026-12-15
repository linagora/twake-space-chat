import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { aliceMarksDirectWithBob, createRoom } from './rooms'
import { ASSISTANT, routeTwakeServices } from './twakeServices'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// A header button opens Twake Assistant beside the room, as a Cozy intent
// (OPEN io.cozy.ai.chat.conversations), given the messages of the room as
// text. « Insert » under an answer adds it to the draft of the composer.
test('a user summarises a room with Twake Assistant beside it and puts the answer in the draft', async ({
  app,
  browser,
  screen
}) => {
  const services = await routeTwakeServices(browser, ASSISTANT)
  const stamp = String(Date.now())
  const name = `Assistant panel ${stamp}`
  await createRoom(name, `Lunch at noon ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const input = screen.getByTestId('composer-input')
  await input.fill('Thanks for waiting')
  const button = screen.getByTestId('header-assistant-panel')
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await button.click()

  await expect(button).toHaveAttribute('aria-pressed', 'true')
  await expect(screen.getByTestId('assistant-panel')).toBeVisible({
    timeout: 30_000
  })
  expect(JSON.parse(services.intent)).toMatchObject({
    data: {
      attributes: { action: 'OPEN', type: 'io.cozy.ai.chat.conversations' }
    }
  })
  const assistant = browser.frameLocator(
    '[data-testid="assistant-panel"] iframe'
  )
  await expect(
    assistant.getByRole('heading', { name: 'Twake Assistant' })
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('assistant-panel-loading')).toHaveCount(0)
  // The assistant is given the messages of the room as text
  await expect(assistant.getByTestId('assistant-content')).toContainText(
    `Lunch at noon ${stamp}`
  )
  // Bob's message is new to alice: new messages, the conversation, the
  // decisions and tasks, each chip in words, never its bare name
  const chips = assistant.getByTestId('assistant-chip')
  await expect(chips).toHaveCount(3)
  for (const chip of await chips.all()) {
    const label = (await chip.textContent()) ?? ''
    expect(label.length).toBeGreaterThan(8)
    expect(['new', 'all', 'actions']).not.toContain(label)
  }

  await chips.nth(1).click()
  await assistant.getByTestId('assistant-insert').click()

  // Under what was typed, which stays
  await expect(input).toContainText('Thanks for waiting')
  await expect(input).toContainText('Answer:')
  // The pane stays open for the next request
  await expect(screen.getByTestId('assistant-panel')).toBeVisible()

  // The button closes it
  await button.click()
  await expect(screen.getByTestId('assistant-panel')).toHaveCount(0)
  await expect(button).toHaveAttribute('aria-pressed', 'false')
})

test('no button in an encrypted conversation, nor anything sent to the assistant', async ({
  app,
  browser,
  screen
}) => {
  const services = await routeTwakeServices(browser, ASSISTANT)
  const name = `Assistant private ${String(Date.now())}`
  const roomId = await createRoom(name, 'Just between us', [], {
    encrypted: true
  })
  await aliceMarksDirectWithBob(roomId)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('header-assistant-panel')).toHaveCount(0)
  expect(services.intent).toBe('')
})

test('the assistant closes when the user goes to another room', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser, ASSISTANT)
  const stamp = String(Date.now())
  const first = `Assistant first ${stamp}`
  const second = `Assistant second ${stamp}`
  await createRoom(first, `Secret of the first room ${stamp}`)
  await createRoom(second, `Talk of the second room ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, first)
  await screen.getByTestId('header-assistant-panel').click()
  await expect(screen.getByTestId('assistant-panel')).toBeVisible({
    timeout: 30_000
  })

  await openRoom({ screen }, second)

  await expect(screen.getByTestId('assistant-panel')).toHaveCount(0)
  await expect(screen.getByTestId('header-assistant-panel')).toHaveAttribute(
    'aria-pressed',
    'false'
  )
})

test('when the assistant does not show, the pane says so and offers to try again', async ({
  app,
  browser,
  screen
}) => {
  const services = await routeTwakeServices(browser, ASSISTANT)
  const name = `Assistant failing ${String(Date.now())}`
  await createRoom(name, 'Anyone there?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  // The stack refuses the intent
  services.intentStatus = 500
  await screen.getByTestId('header-assistant-panel').click()

  await expect(screen.getByTestId('assistant-panel-failed')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('assistant-panel-loading')).toHaveCount(0)
  // No address of the workplace in what the user reads
  await expect(screen.getByTestId('assistant-panel-failed')).not.toContainText(
    'twake.test'
  )

  services.intentStatus = 200
  await screen.getByTestId('assistant-panel-retry').click()

  const assistant = browser.frameLocator(
    '[data-testid="assistant-panel"] iframe'
  )
  await expect(
    assistant.getByRole('heading', { name: 'Twake Assistant' })
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('assistant-panel-failed')).toHaveCount(0)
})

test('closing the pane while it loads shows no error', async ({
  app,
  browser,
  screen
}) => {
  const services = await routeTwakeServices(browser, ASSISTANT)
  // The stack is slow to answer
  services.ssoDelayMs = 2_000
  const name = `Assistant closing ${String(Date.now())}`
  await createRoom(name, 'Anyone there?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('header-assistant-panel').click()
  await expect(screen.getByTestId('assistant-panel-loading')).toBeVisible()
  await screen.getByTestId('assistant-panel-close').click()

  await expect(screen.getByTestId('assistant-panel')).toHaveCount(0)
  await browser.waitForTimeout(3_000)
  await expect(screen.getByTestId('assistant-panel-failed')).toHaveCount(0)
  await expect(screen.getByText('Anyone there?').first()).toBeVisible()
})

test('from the menu of a thread, the assistant is given that thread alone', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser, ASSISTANT)
  const stamp = String(Date.now())
  const name = `Assistant thread ${stamp}`
  await createRoom(name, `Plan the trip ${stamp}`, [`By train ${stamp}?`])
  await signIn({ app, browser, screen })
  // The size where the thread window lay over the pane (1440 px)
  await browser.setViewport({ width: 1440, height: 900 })
  await openRoom({ screen }, name)

  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await expect(threadWindow).toContainText(`By train ${stamp}?`, {
    timeout: 30_000
  })
  await threadWindow.getByTestId('thread-menu').click()
  await screen.getByTestId('thread-summarise').click()

  // The window is folded, and the pane above it, never covered
  await expect(threadWindow).toHaveAttribute('data-minimized', 'true')
  await expect(threadWindow.getByTestId('composer-input')).toBeHidden()
  await expect(screen.getByTestId('assistant-panel')).toBeVisible()

  const assistant = browser.frameLocator(
    '[data-testid="assistant-panel"] iframe'
  )
  const content = assistant.getByTestId('assistant-content')
  await expect(content).toContainText(`By train ${stamp}?`, { timeout: 30_000 })
  await expect(content).toContainText(`Plan the trip ${stamp}`)
})

// The menu of the root of a thread (« … ») holds « Summarise the thread » in
// its AI item: the same pane as the menu of the thread window, on that thread
// alone, with no thread window opened.
test('a user summarises a thread from the menu of its root message', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser, ASSISTANT)
  const stamp = String(Date.now())
  const name = `Assistant root menu ${stamp}`
  await createRoom(name, `Plan the trip ${stamp}`, [`By train ${stamp}?`])
  await signIn({ app, browser, screen })
  await browser.setViewport({ width: 1440, height: 900 })
  await openRoom({ screen }, name)

  const root = screen.getByTestId('message').filter({
    hasText: `Plan the trip ${stamp}`
  })
  await root.getByTestId('message-hover').hover()
  await root.getByTestId('message-more').click()
  await screen.getByTestId('message-ai').click()
  await screen.getByTestId('message-summarise-thread').click()

  await expect(screen.getByTestId('assistant-panel')).toBeVisible({
    timeout: 30_000
  })
  const content = browser
    .frameLocator('[data-testid="assistant-panel"] iframe')
    .getByTestId('assistant-content')
  await expect(content).toContainText(`By train ${stamp}?`, { timeout: 30_000 })
  await expect(content).toContainText(`Plan the trip ${stamp}`)
})

// « Summarize » of the « … » of the header (extends D933): a period opens the
// same pane on the messages of that period, its first chip « Summarise the
// last 7 days », nothing sent to the assistant until a chip is clicked.
test('a user picks Summarize › Last 7 days in the header menu and gets the period chip first', async ({
  app,
  browser,
  screen
}) => {
  const services = await routeTwakeServices(browser, ASSISTANT)
  const stamp = String(Date.now())
  const name = `Assistant period ${stamp}`
  await createRoom(name, `Planning ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('header-more').click()
  await screen.getByTestId('menu-summarize').click()
  await screen.getByTestId('summary-last7').click()

  await expect(screen.getByTestId('assistant-panel')).toBeVisible({
    timeout: 30_000
  })
  expect(JSON.parse(services.intent)).toMatchObject({
    data: {
      attributes: { action: 'OPEN', type: 'io.cozy.ai.chat.conversations' }
    }
  })
  const assistant = browser.frameLocator(
    '[data-testid="assistant-panel"] iframe'
  )
  await expect(assistant.getByTestId('assistant-content')).toContainText(
    `Planning ${stamp}`,
    { timeout: 30_000 }
  )
  // The period chip first, then the decisions chip
  const chips = assistant.getByTestId('assistant-chip')
  await expect(chips).toHaveCount(2)
  await expect(chips.first()).toContainText('7 days')
})
