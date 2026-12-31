import { type ComponentProps } from 'react'

import { type SignedIn as SignedInType } from './SignedIn'
import { SignedInFrame } from './SignedInFrame'
import { panel, remember, type Loader } from './panel'

// Never beside the panels of lazyPanels.tsx: imported by the first page, they
// could not count on what this chunk holds, and it would split in forty files.
const loadSignedIn: Loader<ComponentProps<typeof SignedInType>> = () =>
  import('./SignedIn').then(module => ({ default: module.SignedIn }))
export const SignedIn = panel(loadSignedIn, SignedInFrame)

// Beside the start of the session, for the same reason as the intents page.
export function preloadSignedIn(): void {
  void remember(loadSignedIn)().catch(() => null)
}
