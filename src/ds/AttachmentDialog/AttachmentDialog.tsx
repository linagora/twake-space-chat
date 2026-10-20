// Local design system: files about to be sent, shown before they go, with a
// caption to write under them in the round field of the room composer.
// Candidate for twake-ui.
import { useId, type ReactElement } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box, Dialog, DialogContent, DialogTitle } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'

import { Composer, type ComposerProps } from '../Composer/Composer'
import {
  type ComposerSuggestion,
  type ComposerTrigger
} from '../Composer/types'

export interface AttachmentDialogProps {
  /** « Send photo.png », « Send 3 files ». */
  title: string
  /** The images about to be sent: one large, several as thumbnails. */
  imageSrcs: readonly string[]
  /** « Add caption ». */
  placeholder: string
  attachLabel: string
  sendLabel: string
  closeLabel: string
  /** The caption to start from: what was typed in the composer. */
  initialCaption?: string
  /** People after « @ », as in the composer. */
  triggers?: readonly ComposerTrigger[]
  emoji?: ComposerProps['emoji']
  /** `picked`: the suggestions chosen while writing the caption. */
  onSend: (caption: string, picked: readonly ComposerSuggestion[]) => void
  /** A file picked with the « + » of the field joins the others. */
  onAttach: (file: File) => void
  onCancel: () => void
}

export function AttachmentDialog({
  title,
  imageSrcs,
  placeholder,
  attachLabel,
  sendLabel,
  closeLabel,
  initialCaption = '',
  triggers = [],
  emoji,
  onSend,
  onAttach,
  onCancel
}: AttachmentDialogProps): ReactElement {
  const titleId = useId()
  return (
    <Dialog
      open
      onClose={onCancel}
      size="small"
      aria-labelledby={titleId}
      data-testid="attachment-dialog"
    >
      <Box sx={{ display: 'flex', alignItems: 'center', pr: 2 }}>
        <DialogTitle
          id={titleId}
          sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}
        >
          {title}
        </DialogTitle>
        <IconAction label={closeLabel} onClick={onCancel}>
          <Icon icon={Cross} />
        </IconAction>
      </Box>
      <DialogContent sx={{ pb: 0 }}>
        {imageSrcs.length > 1 ? (
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(88px, 1fr))',
              gap: 1,
              mb: 2
            }}
          >
            {imageSrcs.map(src => (
              <Box
                key={src}
                component="img"
                src={src}
                // The title counts them
                alt=""
                data-testid="attachment-image"
                sx={{
                  display: 'block',
                  width: '100%',
                  aspectRatio: '1 / 1',
                  objectFit: 'cover',
                  borderRadius: 2
                }}
              />
            ))}
          </Box>
        ) : imageSrcs[0] ? (
          <Box
            component="img"
            src={imageSrcs[0]}
            // The title names it
            alt=""
            data-testid="attachment-image"
            sx={{
              display: 'block',
              maxWidth: '100%',
              maxHeight: 320,
              objectFit: 'contain',
              mx: 'auto',
              mb: 2,
              borderRadius: 2
            }}
          />
        ) : null}
      </DialogContent>
      <Composer
        plain
        allowEmpty
        autoFocus
        placeholder={placeholder}
        attachLabel={attachLabel}
        sendLabel={sendLabel}
        initialText={initialCaption}
        triggers={triggers}
        emoji={emoji}
        onAttach={onAttach}
        onSend={onSend}
      />
    </Dialog>
  )
}
