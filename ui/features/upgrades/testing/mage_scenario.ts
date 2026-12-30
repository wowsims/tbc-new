import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { PoolEntry } from '../model/engine/pool';
import type { PlayerGear } from '../model/engine/seams/gear-source';
import type { RaidSimRequest } from '../model/engine/seams/sim-runner';
import { SIM_ORDER } from '../model/engine/slots';
import { RecordedGearSource } from './recorded_gear_source';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const GEAR = JSON.parse(readFileSync(path.join(REPO_ROOT, 'ui/specs/mage/dps/gear_sets/p3ArcaneSword.gear.json'), 'utf8')) as {
	items: Array<{ id?: number; enchant?: number; gems?: number[] }>;
};

export const MAGE_CHAR = { name: 'syn-mage' };
const playerGear: PlayerGear = {
	items: GEAR.items.map((item, i) => ({
		id: item.id ?? 0,
		slot: SIM_ORDER[i]!,
		gems: item.gems ?? [],
		...(item.enchant ? { enchant: item.enchant } : {}),
	})),
};

export const mageGearSource = () => new RecordedGearSource({ gear: new Map([['mage', playerGear]]) });

export const mageSkeleton = () =>
	({
		raid: {
			parties: [{ players: [{ name: 'synthetic', class: 'ClassMage', talentsString: '0-0-0', equipment: { items: GEAR.items.map(i => ({ ...i })) } }] }],
		},
		encounter: { duration: 180, targets: [{ level: 73 }] },
	}) as unknown as RaidSimRequest;

export const mageEntry = (itemId: number, slot: PoolEntry['slot']): PoolEntry => ({
	itemId,
	name: `item ${itemId}`,
	slot,
	phase: 3,
	source: { kind: 'raid', zone: 'Black Temple' },
});
