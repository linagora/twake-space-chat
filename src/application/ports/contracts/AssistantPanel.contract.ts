import {
  type AssistantContext,
  type AssistantPanel
} from '@/application/ports/AssistantPanel'

export interface AssistantPanelSubject {
  port: AssistantPanel
  makeContainer(): HTMLElement
  ready(): Promise<void>
  insert(text: string): Promise<void>
  closeByUser(): Promise<void>
  fail(): Promise<void>
  drawnIn(): Promise<HTMLElement | null>
}

export const CONTEXT: AssistantContext = {
  content: '2026-12-14 09:05 Alice: Lunch at noon?',
  suggestions: [
    {
      name: 'all',
      message: 'Résumer la conversation',
      instructions: 'Summarise the conversation.'
    }
  ],
  insertLabel: 'Insérer',
  theme: 'dark'
}

export function describeAssistantPanelContract(
  make: () => Promise<AssistantPanelSubject>
): void {
  let subject: AssistantPanelSubject
  let closing: AbortController
  const events = (): {
    seen: string[]
    on: Parameters<AssistantPanel['open']>[2]
  } => {
    const seen: string[] = []
    return {
      seen,
      on: {
        onReady: () => seen.push('ready'),
        onInsert: text => seen.push(`insert:${text}`)
      }
    }
  }
  const open = (
    on: Parameters<AssistantPanel['open']>[2],
    container = subject.makeContainer()
  ): Promise<void> => subject.port.open(container, CONTEXT, on, closing.signal)

  beforeEach(async () => {
    subject = await make()
    closing = new AbortController()
  })
  afterEach(() => {
    closing.abort()
  })

  it('shows the assistant in the element it is given', async () => {
    const container = subject.makeContainer()
    const opening = open(events().on, container)

    expect(await subject.drawnIn()).toBe(container)
    closing.abort()
    await opening
  })

  it('tells when the assistant shows and can be used', async () => {
    const { seen, on } = events()
    const opening = open(on)

    await subject.ready()

    expect(seen).toEqual(['ready'])
    closing.abort()
    await opening
  })

  it('hands over each answer inserted, as often as the user does', async () => {
    const { seen, on } = events()
    const opening = open(on)

    await subject.insert('First')
    await subject.insert('Second')

    expect(seen).toEqual(['insert:First', 'insert:Second'])
    closing.abort()
    await opening
  })

  it('stays open until the user closes it, then resolves without a failure', async () => {
    const opening = open(events().on)
    const settled = jest.fn()
    void opening.then(settled)

    await subject.ready()
    expect(settled).not.toHaveBeenCalled()
    await subject.closeByUser()

    await expect(opening).resolves.toBeUndefined()
  })

  it('resolves without a failure when the caller closes it', async () => {
    const opening = open(events().on)
    await subject.ready()

    closing.abort()

    await expect(opening).resolves.toBeUndefined()
  })

  it('fails to open when the assistant cannot show', async () => {
    const opening = open(events().on)
    const failure = opening.then(
      () => null,
      (error: unknown) => error
    )

    await subject.fail()

    expect(await failure).toBeInstanceOf(Error)
  })

  it('inserts nothing once the caller closed it', async () => {
    const { seen, on } = events()
    const opening = open(on)
    await subject.ready()
    closing.abort()
    await opening

    await subject.insert('Late')

    expect(seen).toEqual(['ready'])
  })
}
