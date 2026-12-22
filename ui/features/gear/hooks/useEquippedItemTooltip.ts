import { useSimHost } from '@sim/context/SimHostContext';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { useEquippedItemWowheadDataset } from '@ui-kit/hooks/useEquippedItemWowheadDataset';

/** The Wowhead tooltip of an item the sim's own player wears or could wear, as props for its anchor. */
export const useEquippedItemTooltip = (item: EquippedItem | null | undefined) => useEquippedItemWowheadDataset(useSimHost().player, item);
