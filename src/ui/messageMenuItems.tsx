import { Download, Drive, Icon, Laptop, Link } from '@linagora/twake-icons'

import { type MessageToolbarMenuItem } from '@/ds/MessageToolbar/MessageToolbar'

import { type Translate } from './useI18n'
import { type MessageActions } from './useMessageActions'

/**
 * « Copy link » of the web addresses in a message's text: one item that
 * copies the URL, or, with several, an item whose submenu has a row per URL.
 * Nothing without a link. Used by: MessageToolbarFor (the menu « … »).
 */
export function webLinkItems(
  t: Translate,
  actions: Pick<MessageActions, 'webLinks' | 'onCopyWebLink'>
): MessageToolbarMenuItem[] {
  const { webLinks = [], onCopyWebLink } = actions
  const [only, ...others] = webLinks
  if (only === undefined) return []
  const base = {
    label: t('chat.copyWebLink'),
    icon: <Icon icon={Link} size={16} />,
    'data-testid': 'message-copy-web-link'
  }
  if (others.length === 0) {
    return [
      {
        ...base,
        onClick: () => {
          onCopyWebLink?.(only)
        }
      }
    ]
  }
  return [
    {
      ...base,
      onClick: () => undefined,
      submenu: {
        label: base.label,
        rows: webLinks.map((url, index) => ({
          key: url,
          label: url,
          'data-testid': `message-copy-web-link-${String(index)}`,
          onClick: () => {
            onCopyWebLink?.(url)
          }
        }))
      }
    }
  ]
}

/**
 * « Download » of a file: with Twake Drive a submenu « To Twake Drive » /
 * « To my device », otherwise the plain item. Nothing without a file.
 * Used by: MessageToolbarFor (the menu « … »).
 */
export function downloadItems(
  t: Translate,
  actions: Pick<MessageActions, 'onDownload' | 'onSaveToDrive' | 'onSeeInDrive'>
): MessageToolbarMenuItem[] {
  const { onDownload, onSaveToDrive, onSeeInDrive } = actions
  if (!onDownload) return []
  const base = {
    label: t('chat.downloadFile'),
    icon: <Icon icon={Download} size={16} />,
    'data-testid': 'message-download'
  }
  if (!onSaveToDrive) return [{ ...base, onClick: onDownload }]
  return [
    {
      ...base,
      onClick: () => undefined,
      submenu: {
        label: base.label,
        rows: [
          onSeeInDrive
            ? {
                key: 'see-in-drive',
                label: t('chat.seeInDrive'),
                avatar: <Icon icon={Drive} size={16} />,
                'data-testid': 'message-see-in-drive',
                onClick: onSeeInDrive
              }
            : {
                key: 'drive',
                label: t('chat.downloadToDrive'),
                avatar: <Icon icon={Drive} size={16} />,
                'data-testid': 'message-download-drive',
                onClick: onSaveToDrive
              },
          {
            key: 'device',
            label: t('chat.downloadToDevice'),
            avatar: <Icon icon={Laptop} size={16} />,
            'data-testid': 'message-download-device',
            onClick: onDownload
          }
        ]
      }
    }
  ]
}
