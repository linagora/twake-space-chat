// Local design system: what lies behind a conversation, its messages and its
// composer: the light blue paper of the Figma mockups (Dxxx) with its drawings (the
// pattern of twake-on-matrix, `public/chat-background.png`), the usual grey
// alone in the dark scheme. Inside Twake Space (`data-embedded` on the root),
// none: the room is a part of Space, not of Twake Chat (D99), on the paper
// of the theme as the rest of the page (ADR 010 of Twake Space).
import { type Theme } from '@mui/material/styles'

const PAPER = '222 228 252'

export const wallpaper = (theme: Theme): object => ({
  backgroundColor: `rgb(${PAPER})`,
  // The drawings at a tenth of their ink: the paper laid over them at 90 %.
  // Fixed to the window, so that the timeline and the composer show one sheet
  backgroundImage: `linear-gradient(rgb(${PAPER} / 0.9), rgb(${PAPER} / 0.9)), url(/chat-background.png)`,
  backgroundAttachment: 'fixed',
  ...theme.applyStyles('dark', {
    backgroundColor: theme.vars.palette.background.default,
    backgroundImage: 'none'
  }),
  // Only the root may carry it, set once by the page that starts the app;
  // after the dark scheme and heavier, in both schemes
  'html[data-embedded] &': {
    backgroundColor: theme.vars.palette.background.paper,
    backgroundImage: 'none'
  }
})
