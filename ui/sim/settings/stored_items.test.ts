import { Player } from '@generated/proto/api';
import { EquipmentSpec, ItemSwap, Spec } from '@generated/proto/common';
import { IndividualSimSettings, SavedGearSet, SavedSettings } from '@generated/proto/ui';
import { describe, expect, it } from 'vitest';

import { PlayerSpecs } from '../player/specs';
import type { Env } from '../state/env';
import { SETTINGS_STORAGE_SUFFIX } from '../state/persistence';
import { SAVED_CHARACTER_STORAGE_KEY, SAVED_GEAR_STORAGE_KEY, SAVED_SETTINGS_STORAGE_KEY, specStorageKey } from '../state/storage_keys';
import { BULK_SETTINGS_STORAGE_KEY } from './bulk_settings';
import { storedItems } from './stored_items';

const warrior = PlayerSpecs.fromProto(Spec.SpecDpsWarrior);
const mage = PlayerSpecs.fromProto(Spec.SpecMage);

const items = (...ids: number[]) => EquipmentSpec.create({ items: ids.map(id => ({ id })) });
const swap = (...ids: number[]) => ItemSwap.create({ items: ids.map(id => ({ id })) });
const settingsWith = (gear: number[], swapped: number[]) =>
	IndividualSimSettings.create({ player: Player.create({ equipment: items(...gear), itemSwap: swap(...swapped) }) });

const envWith = (stored: Record<string, string>): Env => ({ storage: { getItem: (key: string) => stored[key] ?? null } }) as unknown as Env;

const idsOf = (env: Env) => storedItems(env, warrior).items.map(item => item.id);

describe('storedItems', () => {
	it('names the worn and the swapped items of the autosave, and no empty slot', () => {
		const autosave = IndividualSimSettings.toJsonString(settingsWith([1, 0, 2], [0, 3]));

		expect(idsOf(envWith({ [specStorageKey(warrior, SETTINGS_STORAGE_SUFFIX)]: autosave }))).toEqual([1, 2, 3]);
	});

	it('names the items of every saved gear set, of saved settings and of the batch', () => {
		const env = envWith({
			[specStorageKey(warrior, SAVED_GEAR_STORAGE_KEY)]: JSON.stringify({
				Raid: SavedGearSet.toJson(SavedGearSet.create({ gear: items(1) })),
				items: SavedGearSet.toJson(SavedGearSet.create({ gear: items(2) })),
			}),
			[specStorageKey(warrior, SAVED_SETTINGS_STORAGE_KEY)]: JSON.stringify({
				Swap: SavedSettings.toJson(SavedSettings.create({ itemSwap: swap(3) })),
			}),
			[specStorageKey(warrior, BULK_SETTINGS_STORAGE_KEY)]: JSON.stringify({ items: [{ id: 4 }] }),
		});

		expect(idsOf(env)).toEqual([1, 2, 3, 4]);
	});

	it('names the swapped items of the saved characters', () => {
		const env = envWith({
			[specStorageKey(warrior, SAVED_CHARACTER_STORAGE_KEY)]: JSON.stringify({
				Swap: SavedSettings.toJson(SavedSettings.create({ itemSwap: swap(3) })),
			}),
		});

		expect(idsOf(env)).toEqual([3]);
	});

	it('leaves out what another spec stored', () => {
		const autosave = IndividualSimSettings.toJsonString(settingsWith([1], []));

		expect(idsOf(envWith({ [specStorageKey(mage, SETTINGS_STORAGE_SUFFIX)]: autosave }))).toEqual([]);
	});

	it('skips a key it cannot read', () => {
		const env = envWith({
			[specStorageKey(warrior, SETTINGS_STORAGE_SUFFIX)]: '{"player":',
			[specStorageKey(warrior, BULK_SETTINGS_STORAGE_KEY)]: '{"items":[{"id":4}]}',
		});

		expect(idsOf(env)).toEqual([4]);
	});
});
