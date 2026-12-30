import type { PoolEntry } from '../model/engine/pool';

export const weapon = (itemId: number): PoolEntry => ({
	itemId,
	name: `item ${itemId}`,
	slot: 'weapon',
	phase: 3,
	source: { kind: 'raid', zone: 'Black Temple' },
});

const BLIND_SEERS_ICON = 32361;
const JEWEL_OF_INFINITE_POSSIBILITIES = 28734;
const SCEPTER_OF_PURIFICATION = 30911;
export const OFF_HAND_ONLY = [BLIND_SEERS_ICON, JEWEL_OF_INFINITE_POSSIBILITIES, SCEPTER_OF_PURIFICATION];
export const EMERALD_RIPPER_ONE_HANDER = 28524;
export const NEXUS_KEY_TWO_HANDER = 29988;
export const OFFHAND_POOL = [...OFF_HAND_ONLY, EMERALD_RIPPER_ONE_HANDER, NEXUS_KEY_TWO_HANDER].map(weapon);
