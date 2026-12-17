import { type ReactElement } from 'react'

import { Check, Icon, Right } from '@linagora/twake-icons'
import {
  Box,
  FormControlLabel,
  ListItemButton,
  ListItemText,
  Radio,
  RadioGroup,
  Typography,
  type BoxProps
} from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { CAN_HOVER } from '@/ds/hover'
import { DarkMode } from '@/ds/icons'

export function ProfileCard(props: BoxProps): ReactElement {
  return (
    <Box
      {...props}
      sx={{
        border: 1,
        borderColor: 'divider',
        borderRadius: '16px',
        overflow: 'hidden',
        '& > * + *': { borderTop: 1, borderColor: 'divider' }
      }}
    />
  )
}

export function ProfileRow({
  label,
  value,
  onClick,
  'data-testid': testId
}: {
  label: string
  value?: string | null
  onClick: () => void
  'data-testid'?: string
}): ReactElement {
  const isDense = useDense()
  return (
    <ListItemButton
      data-testid={testId}
      onClick={onClick}
      sx={{ minHeight: isDense ? 40 : 56, px: 2, gap: 2 }}
    >
      <ListItemText primary={label} />
      {value ? (
        <Typography color="text.secondary" noWrap>
          {value}
        </Typography>
      ) : null}
      <Icon icon={Right} color="action" />
    </ListItemButton>
  )
}

export type ChoiceDot =
  'success' | 'warning' | 'dnd' | 'disabled' | { emoji: string }

export function ProfileChoice({
  value,
  label,
  inputTestId,
  disabled,
  dot
}: {
  value: string
  label: string
  inputTestId: string
  disabled?: boolean
  dot?: ChoiceDot
}): ReactElement {
  const isDense = useDense()
  return (
    <FormControlLabel
      value={value}
      label={
        dot ? (
          <Box
            component="span"
            sx={{ display: 'inline-flex', alignItems: 'center', gap: 1.5 }}
          >
            {typeof dot === 'object' ? (
              <Box
                component="span"
                aria-hidden
                data-testid="choice-dot-emoji"
                sx={{
                  width: 10,
                  display: 'inline-flex',
                  justifyContent: 'center',
                  fontSize: 14,
                  lineHeight: 1,
                  flexShrink: 0
                }}
              >
                {dot.emoji}
              </Box>
            ) : dot === 'dnd' ? (
              <Box
                component="span"
                aria-hidden
                data-testid="choice-dot-dnd"
                sx={{
                  width: 10,
                  height: 10,
                  display: 'inline-flex',
                  flexShrink: 0,
                  color: 'error.main',
                  '& svg': {
                    width: '100%',
                    height: '100%',
                    fill: 'currentColor'
                  }
                }}
              >
                <DarkMode />
              </Box>
            ) : (
              <Box
                component="span"
                aria-hidden
                data-testid={`choice-dot-${dot}`}
                sx={{
                  width: 10,
                  height: 10,
                  borderRadius: '50%',
                  flexShrink: 0,
                  backgroundColor:
                    dot === 'disabled' ? 'text.disabled' : `${dot}.main`
                }}
              />
            )}
            {label}
          </Box>
        ) : (
          label
        )
      }
      labelPlacement="start"
      disabled={disabled}
      sx={{
        m: 0,
        minHeight: isDense ? 40 : 56,
        pl: 2,
        justifyContent: 'space-between',
        '&:not(:first-of-type)': { borderTop: 1, borderColor: 'divider' },
        [CAN_HOVER]: { '&:hover': { backgroundColor: 'action.hover' } }
      }}
      control={
        <Radio
          disableRipple
          icon={<Box sx={{ width: 24, height: 24 }} />}
          checkedIcon={<Icon icon={Check} color="primary" />}
          slotProps={{ input: { 'data-testid': inputTestId } as object }}
        />
      }
    />
  )
}

export function ProfileChoices({
  choices,
  value,
  onChange,
  label,
  labelledBy,
  disabled
}: {
  choices: readonly {
    value: string
    label: string
    testId: string
    dot?: ChoiceDot
  }[]
  value: string
  onChange: (value: string) => void
  label?: string
  labelledBy?: string
  disabled?: boolean
}): ReactElement {
  return (
    <ProfileCard>
      <RadioGroup
        aria-label={label}
        aria-labelledby={labelledBy}
        value={value}
        onChange={(_event, next) => {
          onChange(next)
        }}
      >
        {choices.map(choice => (
          <ProfileChoice
            key={choice.value}
            value={choice.value}
            label={choice.label}
            inputTestId={choice.testId}
            disabled={disabled}
            dot={choice.dot}
          />
        ))}
      </RadioGroup>
    </ProfileCard>
  )
}
