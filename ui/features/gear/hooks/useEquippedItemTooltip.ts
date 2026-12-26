import { useSimHost } from '@sim/context/SimHostContext';
import { useWowheadDataset } from '@sim/hooks/useWowheadDataset';
import { equippedItemWowheadTooltipData } from '@sim/proto/action_id/tooltip_data';
import type { EquippedItem } from '@sim/proto/equipped_item';
import type { TooltipAttributes } from '@sim/proto/tooltips';
import { useMemo } from 'react';

/** The Wowhead tooltip of an item the sim's own player wears or could wear, as props for its anchor. */
export const useEquippedItemTooltip = (item: EquippedItem | null | undefined): TooltipAttributes => {
	const { player } = useSimHost();
	const resolve = useMemo(() => (item ? () => equippedItemWowheadTooltipData(player, item) : null), [player, item]);
	return useWowheadDataset(resolve);
};
