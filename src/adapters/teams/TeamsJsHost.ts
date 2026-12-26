import { app } from '@microsoft/teams-js'

export async function fetchSubPageId(): Promise<string | null> {
  await app.initialize()
  const context = await app.getContext()
  return context.page.subPageId ?? null
}
