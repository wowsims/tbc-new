import type { ConsumesSpec } from '@generated/proto/common';

export type StoredImbues = Partial<Pick<ConsumesSpec, 'mhImbueId' | 'ohImbueId' | 'swapMhImbueId' | 'swapOhImbueId'>>;

// Before version 16 the stones' pickers also listed a shaman's own imbues, which the sim never read.
const SHAMAN_IMBUES = [25485, 25489, 25500, 25505];

/** The weapon imbues of consumables stored before version 16, when a hand's stone, oil or poison counted for the weapons of both sets. */
export const imbuesPerWeaponSet = ({ mhImbueId = 0, ohImbueId = 0, ...swap }: StoredImbues, enableItemSwap: boolean): StoredImbues => {
	const mh = SHAMAN_IMBUES.includes(mhImbueId) ? 0 : mhImbueId;
	const oh = SHAMAN_IMBUES.includes(ohImbueId) ? 0 : ohImbueId;
	return { ...swap, mhImbueId: mh, ohImbueId: oh, ...(enableItemSwap ? { swapMhImbueId: mh, swapOhImbueId: oh } : {}) };
};
