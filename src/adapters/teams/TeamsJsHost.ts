import { app, authentication } from '@microsoft/teams-js'

export async function startInTeams(): Promise<void> {
  await app.initialize()
}

export async function fetchOpening(): Promise<{
  subPageId: string | null
  language: string | null
}> {
  await app.initialize()
  const context = await app.getContext()
  return {
    subPageId: context.page.subPageId ?? null,
    language: context.app.locale || null
  }
}

export async function fetchAppId(): Promise<string | null> {
  await app.initialize()
  const context = await app.getContext()
  return context.app.appId?.toString() ?? null
}

export async function fetchTeamsToken(): Promise<string> {
  await app.initialize()
  return await authentication.getAuthToken()
}

export async function beforeTeamsCloses(
  finish: () => Promise<void>
): Promise<void> {
  await app.initialize()
  app.lifecycle.registerBeforeSuspendOrTerminateHandler(finish)
}

export async function openSignInWindow(url: string): Promise<string> {
  await app.initialize()
  return await authentication.authenticate({ url, width: 520, height: 680 })
}

export async function answerSignIn(callbackUrl: string): Promise<void> {
  await app.initialize()
  authentication.notifySuccess(callbackUrl)
}

export async function refuseSignIn(reason: string): Promise<void> {
  await app.initialize()
  authentication.notifyFailure(reason)
}
