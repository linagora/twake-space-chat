// Local design system: a file or a folder shared from Twake Drive, under the
// message that links it: its icon, name, a line of what it is, and « Twake
// Drive » with « Open » at the foot. Candidate for twake-ui.
import { type ReactElement } from 'react'

import {
  FileTypeAudio,
  FileTypeFiles,
  FileTypeFolder,
  FileTypeImage,
  FileTypePdf,
  FileTypeSheet,
  FileTypeSlide,
  FileTypeText,
  FileTypeVideo,
  FileTypeZip,
  Icon
} from '@linagora/twake-icons'
import { Box, Typography } from '@linagora/twake-mui'

import { CAN_HOVER } from '@/ds/hover'
import { oneLine } from '@/ds/text'

export type DriveFileFamily =
  | 'archive'
  | 'pdf'
  | 'image'
  | 'video'
  | 'audio'
  | 'sheet'
  | 'slide'
  | 'text'
  | 'other'

export interface DriveFileCardProps {
  /** The public share, which opens in Twake Drive. */
  href: string
  name: string
  isFolder: boolean
  /** « ZIP · 5.9 MB » or « Folder », in the language of the reader; empty: none. */
  detail: string
  /** « Twake Drive ». */
  siteLabel: string
  /** « Open », in the language of the reader. */
  openLabel: string
  /** What a file is, for its icon; absent: a plain file. */
  family?: DriveFileFamily
}

const WIDTH = 320
const TILE = 44

const FILE_ICONS = {
  archive: FileTypeZip,
  pdf: FileTypePdf,
  image: FileTypeImage,
  video: FileTypeVideo,
  audio: FileTypeAudio,
  sheet: FileTypeSheet,
  slide: FileTypeSlide,
  text: FileTypeText,
  other: FileTypeFiles
} as const

/** The tile of the icon: the folder, or the file tinted by its family. */
function Tile({
  isFolder,
  family
}: Pick<DriveFileCardProps, 'isFolder'> & {
  family: DriveFileFamily
}): ReactElement {
  return (
    <Box
      aria-hidden
      data-testid={isFolder ? 'drive-folder-icon' : 'drive-file-icon'}
      sx={theme => ({
        flexShrink: 0,
        width: TILE,
        height: TILE,
        borderRadius: '8px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.vars.palette.action.hover
      })}
    >
      <Icon icon={isFolder ? FileTypeFolder : FILE_ICONS[family]} size={28} />
    </Box>
  )
}

/**
 * A Twake Drive share as a card: the whole card is one link to the share, in
 * a new tab.
 *
 * How it works: pure props, already in the language of the reader. The
 * colours come from `theme.vars` so that the card follows the dark scheme.
 * The click is counted by its static test id (`ui/analyticsCapture.ts`).
 *
 * Used by: ui/DriveFileCardOf.
 */
export function DriveFileCard({
  href,
  name,
  isFolder,
  detail,
  siteLabel,
  openLabel,
  family = 'other'
}: DriveFileCardProps): ReactElement {
  return (
    <Box
      data-testid="drive-file-card"
      sx={theme => ({
        mt: 1,
        width: WIDTH,
        maxWidth: '100%',
        borderRadius: '12px',
        border: 1,
        borderColor: 'divider',
        backgroundColor: theme.vars.palette.background.paper,
        overflow: 'hidden'
      })}
    >
      <Box
        component="a"
        href={href}
        target="_blank"
        rel="noreferrer noopener"
        data-testid="drive-file-card-link"
        sx={theme => ({
          display: 'grid',
          gap: 1.25,
          p: 1.5,
          // `&&`: out-ranks the blue `& a` of the message bubble
          '&&': { color: theme.vars.palette.text.primary },
          textDecoration: 'none',
          [CAN_HOVER]: {
            '&:hover': { backgroundColor: theme.vars.palette.action.hover }
          }
        })}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
          <Tile isFolder={isFolder} family={family} />
          <Box sx={{ minWidth: 0, display: 'grid' }}>
            <Typography
              variant="subtitle2"
              component="span"
              sx={{ fontWeight: 600, ...oneLine }}
            >
              {name}
            </Typography>
            {detail ? (
              <Typography
                variant="caption"
                component="span"
                sx={theme => ({
                  color: theme.vars.palette.text.secondary,
                  ...oneLine
                })}
              >
                {detail}
              </Typography>
            ) : null}
          </Box>
        </Box>
        <Box
          sx={theme => ({
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            pt: 1,
            borderTop: 1,
            borderColor: 'divider',
            typography: 'caption',
            color: theme.vars.palette.text.secondary
          })}
        >
          <span>{siteLabel}</span>
          <Box
            component="span"
            sx={theme => ({
              color: theme.vars.palette.primary.main,
              fontWeight: 500
            })}
          >
            {openLabel} <span aria-hidden>→</span>
          </Box>
        </Box>
      </Box>
    </Box>
  )
}
