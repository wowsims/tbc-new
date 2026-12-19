import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Spec } from '@generated/proto/common';
import { UIDatabase, type UIItem } from '@generated/proto/ui';
import { MISSING_ITEM_EFFECTS } from '@sim/constants/missing_effects_auto_gen';
import { PlayerSpecs } from '@sim/player/specs';
import { canEquipItem } from '@sim/proto/items';

import type { PagePoolHost } from '../model/data/data';
import tierExchange from '../model/data/tier-exchange.json';
import type { PoolEntry } from '../model/engine/pool';
import type { SpecId } from '../model/engine/types';
import { type PresetGearSet, selectPool } from '../model/pool_source';
import presetsFixture from '../model/pool_source.presets.fixture.json';
import { protoSpecFor, specIdFor } from '../model/spec_id';
import { indexExchange, itemSourcesFromDb, type SourceDb, type TierExchange } from '../utils/item_sources';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

export const TEST_DB = UIDatabase.fromJson(JSON.parse(readFileSync(path.join(REPO_ROOT, 'assets/database/db.json'), 'utf8')), { ignoreUnknownFields: true });

const byId = new Map(TEST_DB.items.map(item => [item.id, item]));
export const testItem = (id: number): UIItem | undefined => byId.get(id);
export const testItemPhase = (id: number): number | undefined => byId.get(id)?.phase;
export const TEST_MISSING_IDS: ReadonlySet<number> = new Set(MISSING_ITEM_EFFECTS.keys());

const zonesById = new Map(TEST_DB.zones.map(zone => [zone.id, zone]));
const npcsById = new Map(TEST_DB.npcs.map(npc => [npc.id, npc]));
export const TEST_SOURCE_DB: SourceDb = {
	getZone: id => zonesById.get(id) ?? null,
	getNpc: id => npcsById.get(id) ?? null,
	getItemById: testItem,
};
export const TEST_EXCHANGE = indexExchange(tierExchange as TierExchange);
export const testSourcesOf = (item: UIItem) => itemSourcesFromDb(item, TEST_SOURCE_DB, TEST_EXCHANGE);

export const TEST_PRESETS = (presetsFixture as { specs: Record<string, PresetGearSet[]> }).specs;

export const RANKED_SPEC_IDS: readonly SpecId[] = Object.values(Spec)
	.filter((spec): spec is Spec => typeof spec === 'number')
	.flatMap(spec => specIdFor(spec) ?? []);

const canEquipFor = (spec: SpecId) => {
	const playerSpec = PlayerSpecs.fromProto(protoSpecFor(spec));
	return (item: UIItem) => canEquipItem(item, playerSpec, undefined);
};

export const dbPoolFor = (spec: SpecId, phase: number): PoolEntry[] =>
	selectPool(TEST_DB.items, canEquipFor(spec), TEST_PRESETS[spec]!, TEST_MISSING_IDS, phase, testSourcesOf);

export const dbPoolHost = (spec: SpecId) =>
	({
		sim: { db: { getAllItems: () => TEST_DB.items, ...TEST_SOURCE_DB } },
		player: { getPlayerSpec: () => PlayerSpecs.fromProto(protoSpecFor(spec)), getGear: () => ({ getEquippedItems: () => [] }) },
		individualConfig: {
			presets: {
				gear: TEST_PRESETS[spec]!.map(p => ({
					name: p.name,
					...(p.phase !== undefined ? { phase: p.phase } : {}),
					...(p.group !== undefined ? { group: p.group } : {}),
					gear: { items: p.itemIds.map(id => ({ id })) },
				})),
			},
		},
	}) as unknown as PagePoolHost;
