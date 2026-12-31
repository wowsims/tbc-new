import { Spec } from '@generated/proto/common';

import type { Player } from '../player/player';

export type ImbueField = 'mhImbueId' | 'ohImbueId' | 'swapMhImbueId' | 'swapOhImbueId';

/** The enhancement shaman's own imbue on the weapon whose stone or oil `field` holds. A weapon holds one temporary enchant, so the sim leaves the stone out. */
export const shamanImbue = (player: Player<any>, field: ImbueField) => {
	if (player.getSpec() !== Spec.SpecEnhancementShaman) return undefined;
	const { classOptions, imbueOh, imbueOhSwap } = (player as Player<Spec.SpecEnhancementShaman>).getSpecOptions();
	return { mhImbueId: classOptions?.imbueMh, ohImbueId: imbueOh, swapMhImbueId: classOptions?.imbueMhSwap, swapOhImbueId: imbueOhSwap }[field];
};
