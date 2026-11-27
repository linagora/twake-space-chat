import {
  Fragment,
  lazy,
  Suspense,
  type ComponentProps,
  type ComponentType,
  type ReactElement,
  type ReactNode
} from 'react'

import { requestVersionCheck } from '@linagora/twake-react-new-version'

import { PickerPlaceholder } from '@/ds/EmojiPicker/PickerPlaceholder'

import { PanelLoadFailed } from './PanelLoadFailed'
import { loadEmojiCatalog } from './emojis'

// What a room does not need to show itself: each has its own chunk, loaded at
// its first use and fetched on idle after the first paint (`prefetchPanels`),
// so that the first use does not wait on the network (D534). Only these
// wrappers may import them: any other import brings them back in the first page.
const loaders = {
  CallView: () =>
    import('./calls/CallView').then(module => ({ default: module.CallView })),
  PollDialog: () =>
    import('./PollDialog').then(module => ({ default: module.PollDialog })),
  MeetingDialog: () =>
    import('./MeetingDialog').then(module => ({
      default: module.MeetingDialog
    })),
  MeetingEventDialog: () =>
    import('./MeetingEventDialog').then(module => ({
      default: module.MeetingEventDialog
    })),
  TaskDialog: () =>
    import('./TaskDialog').then(module => ({ default: module.TaskDialog })),
  SpaceLanding: () =>
    import('./SpaceLanding').then(module => ({
      default: module.SpaceLanding
    })),
  CreatePage: () =>
    import('./CreatePage').then(module => ({ default: module.CreatePage })),
  CreateRoomScreen: () =>
    import('./CreateRoomScreen').then(module => ({
      default: module.CreateRoomScreen
    })),
  CreateRoomView: () =>
    import('./CreateRoomScreen').then(module => ({
      default: module.CreateRoomView
    })),
  RoomPdfViewer: () =>
    import('./RoomPdfViewer').then(module => ({
      default: module.RoomPdfViewer
    })),
  RoomImageViewer: () =>
    import('./RoomImageViewer').then(module => ({
      default: module.RoomImageViewer
    })),
  ScheduledMessagesView: () =>
    import('./ScheduledMessagesView').then(module => ({
      default: module.ScheduledMessagesView
    })),
  EmojiPickerPanel: () =>
    import('./EmojiPickerPanel').then(module => ({
      default: module.EmojiPickerPanel
    }))
}

/**
 * A chunk that does not load (a tab older than the deployment, the network)
 * would take the whole page with it: nothing above catches it, and React drops
 * the tree. Only the load is caught: a panel that breaks once drawn is a bug.
 * A failed load is the usual sign of an older tab: the dialog of a new
 * version checks at once (`requestVersionCheck`, D594).
 */
export function orLoadFailed<P extends object>(
  load: () => Promise<{ default: ComponentType<P> }>,
  Frame: ComponentType<{ children?: ReactNode }> = Fragment
): () => Promise<{ default: ComponentType<P> }> {
  return () =>
    load().catch((error: unknown) => {
      reportError(error)
      requestVersionCheck()
      return {
        default: (({ onClose }: { onClose?: () => void }) => (
          <Frame>
            <PanelLoadFailed onClose={onClose} />
          </Frame>
        )) as ComponentType<P>
      }
    })
}

function panel<P extends object>(
  load: () => Promise<{ default: ComponentType<P> }>,
  Frame: ComponentType<{ children?: ReactNode }> = Fragment
): (props: P) => ReactElement {
  const Lazy = lazy(orLoadFailed(load, Frame))
  return function Panel(props: P): ReactElement {
    return (
      <Suspense fallback={<Frame />}>
        <Lazy {...(props as ComponentProps<typeof Lazy>)} />
      </Suspense>
    )
  }
}

export const CallView = panel(loaders.CallView)
export const PollDialog = panel(loaders.PollDialog)
export const MeetingDialog = panel(loaders.MeetingDialog)
export const MeetingEventDialog = panel(loaders.MeetingEventDialog)
export const TaskDialog = panel(loaders.TaskDialog)
export const SpaceLanding = panel(loaders.SpaceLanding)
export const CreatePage = panel(loaders.CreatePage)
export const CreateRoomScreen = panel(loaders.CreateRoomScreen)
export const CreateRoomView = panel(loaders.CreateRoomView)
export const RoomPdfViewer = panel(loaders.RoomPdfViewer)
export const RoomImageViewer = panel(loaders.RoomImageViewer)
export const ScheduledMessagesView = panel(loaders.ScheduledMessagesView)
export const EmojiPickerPanel = panel(
  loaders.EmojiPickerPanel,
  PickerPlaceholder
)

// The window of a call in the page (D571) and out of the tab (D618): mounted by
// FramedShell only during a call, and out of `loaders` so that nothing of them
// is fetched without one
export const FloatingCall = panel<object>(() =>
  import('./calls/FloatingCall').then(module => ({
    default: module.FloatingCall
  }))
)
export const PipCall = panel<object>(() =>
  import('./calls/PipCall').then(module => ({ default: module.PipCall }))
)

// `navigator.connection` is Chromium only: Safari and Firefox have none, and
// prefetch as if the user had asked for nothing
const savesData = (): boolean =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    ?.saveData === true

/**
 * Fetches ahead what a room opens later, so that its first use waits for
 * nothing (D534): the chunks of the panels, and the emoji names of `lang`.
 *
 * How it works: one `requestIdleCallback` (five seconds at most; a timer of
 * two seconds where the browser has none) imports every chunk of `loaders`
 * and calls `loadEmojiCatalog`, which keeps the catalogue it builds: the
 * picker then reads it from memory. A chunk that fails is fetched again at its
 * first use, and so are emoji names that failed: `loadEmojiCatalog` forgets a
 * failed fetch, the picker asks again when it opens.
 * Nothing is fetched for a user who asked the browser to save data.
 *
 * Used by: RoomsScreen, in an Effect.
 *
 * @param lang - the language of the app; none fetches no emoji names
 * @returns what cancels the fetch while it has not started
 */
export function prefetchPanels(lang?: string): () => void {
  if (savesData()) return () => undefined
  const run = (): void => {
    for (const load of Object.values(loaders)) void load().catch(() => null)
    if (lang) void loadEmojiCatalog(lang).catch(() => null)
  }
  if (typeof requestIdleCallback !== 'function') {
    const timer = setTimeout(run, 2000)
    return () => {
      clearTimeout(timer)
    }
  }
  const handle = requestIdleCallback(run, { timeout: 5000 })
  return () => {
    cancelIdleCallback(handle)
  }
}
