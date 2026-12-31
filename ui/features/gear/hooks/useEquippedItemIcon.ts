import { useActionId } from '@sim/hooks/useActionId';
import type { EquippedItem } from '@sim/proto/equipped_item';
import { useMemo } from 'react';

import { useEquippedItemTooltip } from './useEquippedItemTooltip';

/** An equipped item's icon, name and link, with its tooltip's attributes. */
export const useEquippedItemIcon = (item: EquippedItem | null | undefined) => {
	const actionId = useMemo(() => item?.asActionId(), [item]);
	return { ...useActionId(actionId), tooltip: useEquippedItemTooltip(item) };
};
