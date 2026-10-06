// Local design system: what lies behind a conversation, its messages and its
// composer: the warm paper of the Flutter Twake Chat with its drawings (the
// pattern of twake-on-matrix, `public/chat-background.png`), the usual grey
// alone in the dark scheme.
import { type Theme } from '@mui/material/styles'

const PAPER = '244 239 232'

export const wallpaper = (theme: Theme): object => ({
  backgroundColor: `rgb(${PAPER})`,
  // The drawings at a tenth of their ink: the paper laid over them at 90 %.
  // Fixed to the window, so that the timeline and the composer show one sheet
  backgroundImage: `linear-gradient(rgb(${PAPER} / 0.9), rgb(${PAPER} / 0.9)), url(/chat-background.png)`,
  backgroundAttachment: 'fixed',
  ...theme.applyStyles('dark', {
    backgroundColor: theme.vars.palette.background.default,
    backgroundImage: 'none'
  })
})
