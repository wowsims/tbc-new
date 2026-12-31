import { ActionId } from '@sim/proto/action_id';
import type { TooltipAttributes } from '@sim/proto/tooltips';
import { useMemo } from 'react';

import { useActionIdTooltip } from './useActionIdTooltip';

/** The tooltip of a talent, by the spell of the rank it shows: a TBC talent has one spell per rank. */
export const useTalentTooltipAnchor = (spellId: number): TooltipAttributes => useActionIdTooltip(useMemo(() => ActionId.fromSpellId(spellId), [spellId]));
