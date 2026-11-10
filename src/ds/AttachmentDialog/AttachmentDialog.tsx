// Local design system: files about to be sent, shown before they go, with a
// caption to write under them in the round field of the room composer.
// A video shows its first frame, or its name and size when the browser
// cannot read it; any other file shows a tile with its name and size. Candidate for twake-ui.
import { useId, useState, type ReactElement } from 'react'

import { Cross, File, Icon } from '@linagora/twake-icons'
import {
  Box,
  Dialog,
  DialogContent,
  DialogTitle,
  Typography
} from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'

import { Composer, type ComposerProps } from '../Composer/Composer'
import {
  type ComposerSuggestion,
  type ComposerTrigger
} from '../Composer/types'
import { PlayArrow, Videocam } from '../icons'

/** An image or a video about to be sent, from an object URL of the file. */
interface AttachmentPreview {
  src: string
  kind: 'image' | 'video' | 'file'
  /** Shown in place of a video the browser cannot read, and for any file. */
  name: string
  /** « 2.4 MB ». */
  sizeLabel: string
}

export interface AttachmentDialogProps {
  /** « Send photo.png », « Send 3 files ». */
  title: string
  /** The media about to be sent: one large, several as thumbnails. */
  previews: readonly AttachmentPreview[]
  /** « Add caption ». */
  placeholder: string
  attachLabel: string
  sendLabel: string
  closeLabel: string
  /** The caption to start from: what was typed in the composer. */
  initialCaption?: string
  /** The people already picked in `initialCaption`, so they stay mentions. */
  initialPicked?: readonly ComposerSuggestion[]
  /** People after « @ », as in the composer. */
  triggers?: readonly ComposerTrigger[]
  /** The names picked marked in the caption, as in the composer. */
  mentionPattern?: ComposerProps['mentionPattern']
  emoji?: ComposerProps['emoji']
  /** `picked`: the suggestions chosen while writing the caption. */
  onSend: (caption: string, picked: readonly ComposerSuggestion[]) => void
  /** A file picked with the « + » of the field joins the others. */
  onAttach: (file: File) => void
  onCancel: () => void
}

export function AttachmentDialog({
  title,
  previews,
  placeholder,
  attachLabel,
  sendLabel,
  closeLabel,
  initialCaption = '',
  initialPicked,
  triggers = [],
  mentionPattern,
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
      // The sender puts the focus back on the message field when it closes
      disableRestoreFocus
      size="small"
      aria-labelledby={titleId}
      data-testid="attachment-dialog"
    >
      <Box sx={{ display: 'flex', alignItems: 'center', pr: 2 }}>
        <DialogTitle
          id={titleId}
          // A long file name stays on one line
          noWrap
          sx={{ flex: 1, minWidth: 0 }}
        >
          {title}
        </DialogTitle>
        <IconAction
          label={closeLabel}
          data-testid="attachment-dialog-close"
          onClick={onCancel}
        >
          <Icon icon={Cross} />
        </IconAction>
      </Box>
      <DialogContent sx={{ pb: 0 }}>
        {previews.length > 1 ? (
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(88px, 1fr))',
              gap: 1,
              mb: 2
            }}
          >
            {previews.map((preview, index) => (
              <Preview
                key={`${String(index)}-${preview.src}`}
                preview={preview}
                isThumbnail
              />
            ))}
          </Box>
        ) : previews[0] ? (
          <Box sx={{ mb: 2 }}>
            <Preview preview={previews[0]} isThumbnail={false} />
          </Box>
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
        initialPicked={initialPicked}
        triggers={triggers}
        mentionPattern={mentionPattern}
        emoji={emoji}
        onAttach={onAttach}
        onSend={onSend}
      />
    </Dialog>
  )
}

function Preview({
  preview,
  isThumbnail
}: {
  preview: AttachmentPreview
  isThumbnail: boolean
}): ReactElement {
  const [isUnreadable, setIsUnreadable] = useState(false)
  const box = isThumbnail
    ? ({ width: '100%', aspectRatio: '1 / 1', objectFit: 'cover' } as const)
    : ({
        maxWidth: '100%',
        maxHeight: 320,
        objectFit: 'contain',
        mx: 'auto'
      } as const)
  if (isUnreadable || preview.kind === 'file') {
    return (
      <Box
        data-testid="attachment-file"
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          p: 1.5,
          borderRadius: 2,
          bgcolor: 'action.hover',
          // A square holds the icon above the name
          ...(isThumbnail
            ? {
                aspectRatio: '1 / 1',
                flexDirection: 'column',
                justifyContent: 'center',
                textAlign: 'center',
                p: 1
              }
            : {})
        }}
      >
        {preview.kind === 'file' ? (
          <Icon icon={File} size={24} />
        ) : (
          <Box
            component={Videocam}
            aria-hidden
            sx={{ flex: 'none', width: 24, fill: 'currentColor' }}
          />
        )}
        <Box sx={{ minWidth: 0, maxWidth: '100%' }}>
          <Typography variant="body2" noWrap>
            {preview.name}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {preview.sizeLabel}
          </Typography>
        </Box>
      </Box>
    )
  }
  if (preview.kind === 'image') {
    return (
      <Box
        component="img"
        src={preview.src}
        // The title names or counts them
        alt=""
        data-testid="attachment-image"
        sx={{ display: 'block', borderRadius: 2, ...box }}
      />
    )
  }
  return (
    <Box
      sx={{
        position: 'relative',
        width: isThumbnail ? '100%' : 'fit-content',
        maxWidth: '100%',
        mx: 'auto'
      }}
    >
      <Box
        component="video"
        // A frame a little after the start: Safari paints none at 0
        src={`${preview.src}#t=0.1`}
        muted
        playsInline
        preload="metadata"
        aria-hidden
        data-testid="attachment-video"
        // A video without a picture (a codec the browser lacks) shows as a file
        onLoadedMetadata={event => {
          if (event.currentTarget.videoWidth === 0) setIsUnreadable(true)
        }}
        onError={() => {
          setIsUnreadable(true)
        }}
        sx={{ display: 'block', borderRadius: 2, ...box }}
      />
      <Box
        component={PlayArrow}
        aria-hidden
        sx={{
          position: 'absolute',
          insetInlineStart: 8,
          bottom: 8,
          width: 28,
          fill: theme => theme.vars.palette.common.white,
          filter: 'drop-shadow(0 0 4px rgba(0, 0, 0, 0.6))'
        }}
      />
    </Box>
  )
}
