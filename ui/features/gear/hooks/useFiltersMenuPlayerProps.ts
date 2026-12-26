import { useStoreSubscribe } from '@sim/hooks/useStoreSubscribe';
import type { Player } from '@sim/player/player';
import { subscribePlayerField } from '@sim/state/subscriptions';
import { useMemo } from 'react';

import type { FiltersMenuViewProps } from '../components/FiltersMenu';

export type FiltersMenuPlayerProps = Pick<FiltersMenuViewProps, 'armorTypes' | 'weaponTypes' | 'rangedWeaponTypes' | 'canDualWield' | 'raceFaction'>;

/** What the Filters menu offers from the player's class and spec, and the side its race takes. */
export const useFiltersMenuPlayerProps = (player: Player<any>): FiltersMenuPlayerProps => {
	const playerClass = player.getPlayerClass();
	const subscribe = useMemo(() => subscribePlayerField(player, 'race'), [player]);
	const raceFaction = useStoreSubscribe(subscribe, () => player.getFaction());
	return {
		armorTypes: playerClass.armorTypes,
		weaponTypes: playerClass.weaponTypes.map(entry => entry.weaponType),
		rangedWeaponTypes: playerClass.rangedWeaponTypes,
		canDualWield: player.getPlayerSpec().canDualWield,
		raceFaction,
	};
};
