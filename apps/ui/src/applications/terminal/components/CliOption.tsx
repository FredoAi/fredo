import React from 'react';
import { HStack, Icon, RadioCard, Text } from '@chakra-ui/react';
import { LuGithub, LuSquareTerminal, LuTerminal } from 'react-icons/lu';
import { CLI_DESCRIPTION, CLI_LABEL, type TerminalSessionKind } from '../sessionModel';

/**
 * One session-type choice in a single-select `RadioCard` group (shared by the
 * add-session dialog and Settings → Default session type).
 *
 * The identity is always icon + text (never colour alone). All three glyphs are
 * verified `react-icons/lu` exports (v5.6.0): `LuGithub` (Copilot),
 * `LuSquareTerminal` (the plain shell, Spec #2942), `LuTerminal` (OpenCode) —
 * distinct per kind so no two options share a glyph.
 *
 * `aria-checked` is set explicitly on the hidden radio input: it is the
 * DOM-observable selected state the QA plan reads (Ark's native radio carries a
 * `checked` property but no `aria-checked` attribute). The same input carries
 * the `terminal-default-type-<value>` hook (Spec 2942), so the type control is
 * observable in BOTH the add-session dialog and Settings.
 */
function kindIcon(value: TerminalSessionKind) {
  if (value === 'copilot') return LuGithub;
  if (value === 'shell') return LuSquareTerminal;
  return LuTerminal;
}

export const CliOption: React.FC<{
  value: TerminalSessionKind;
  selected: boolean;
  /**
   * Optional token radius for the option card (Settings → Terminal, Spec #3487
   * round 2). Absent by default so the shared add-session dialog's cards render
   * byte-identically.
   *
   * The card carrying the 1 px border and the RadioCard recipe's `border-radius`
   * is the `item` slot — the `<label>` (`RadioCard.Item`), whose recipe default
   * is `--chakra-radii-l2`; `RadioCard.ItemControl`'s recipe radius is
   * `rounded: inherit` (it inherits from that label). The token is therefore
   * applied to the label card and to the ItemControl, both absent by default.
   */
  controlBorderRadius?: 'md';
}> = ({ value, selected, controlBorderRadius }) => (
  <RadioCard.Item
    value={value}
    {...(controlBorderRadius ? { borderRadius: controlBorderRadius } : {})}
  >
    <RadioCard.ItemHiddenInput
      aria-checked={selected}
      data-testid={`terminal-default-type-${value}`}
    />
    <RadioCard.ItemControl
      {...(controlBorderRadius ? { borderRadius: controlBorderRadius } : {})}
    >
      <RadioCard.ItemContent>
        <HStack gap={2}>
          <Icon as={kindIcon(value)} boxSize="16px" color="fg.muted" />
          <RadioCard.ItemText fontWeight="600">{CLI_LABEL[value]}</RadioCard.ItemText>
        </HStack>
        <RadioCard.ItemDescription>
          <Text fontSize="xs" color="fg.muted">
            {CLI_DESCRIPTION[value]}
          </Text>
        </RadioCard.ItemDescription>
      </RadioCard.ItemContent>
      <RadioCard.ItemIndicator
        colorPalette="accent"
        _checked={{ bg: 'accent.strong', borderColor: 'accent.strong' }}
      />
    </RadioCard.ItemControl>
  </RadioCard.Item>
);
