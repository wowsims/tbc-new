import type { ActionId } from '@sim/proto/action_id';
import { actionIdWowheadTooltipData } from '@sim/proto/action_id/tooltip_data';
import type { TooltipAttributes } from '@sim/proto/tooltips';
import { useMemo } from 'react';

import { useWowheadDataset } from './useWowheadDataset';

export const useActionIdTooltip = (actionId: ActionId | null | undefined, useBuffAura?: boolean): TooltipAttributes => {
	const resolve = useMemo(() => (actionId ? () => actionIdWowheadTooltipData(actionId, { useBuffAura }) : null), [actionId, useBuffAura]);
	return useWowheadDataset(resolve);
};
