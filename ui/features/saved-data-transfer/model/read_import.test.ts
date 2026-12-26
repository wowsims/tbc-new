import { savedGroupCodec, savedSettingsCodec } from '@features/settings/model/saved_settings_codec';
import { groupRecord } from '@features/settings/model/settings_groups';
import { ConsumesSpec, Race, Spec } from '@generated/proto/common';
import { SavedSettings } from '@generated/proto/ui';
import i18n from '@i18n/config';
import type { IndividualSimHost } from '@sim/sim_host';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import english from '../../../../assets/locales/en/translation.json';
import { readSavedDataImport } from './read_import';
import { specFullName } from './saved_data_types';
import { encodeSavedData, type SavedDataType } from './transfer_text';

beforeAll(() => {
	i18n.addResourceBundle('en', 'translation', english, true, true);
});
afterAll(() => {
	i18n.removeResourceBundle('en', 'translation');
});

const WHOLE = SavedSettings.create({
	race: Race.RaceHuman,
	consumables: ConsumesSpec.create({ flaskId: 111, foodId: 222, swapMhImbueId: 333 }),
	raidBuffs: { arcaneBrilliance: true },
});

const host = { player: { getSpec: () => Spec.SpecHunter } } as unknown as IndividualSimHost<any>;
const groupCodecs: Partial<Record<SavedDataType, typeof savedSettingsCodec>> = groupRecord(savedGroupCodec);
const sourcesOf = (type: SavedDataType) => ({ codec: groupCodecs[type] ?? savedSettingsCodec, saved: [], storedNames: [], presetNames: [] });
const signal = new AbortController().signal;

const exportOf = (type: SavedDataType, spec = 'SpecHunter') => encodeSavedData({ type, spec, entries: { Raid: SavedSettings.toJson(WHOLE) } });
const read = async (text: string, type: SavedDataType) => readSavedDataImport(text, host, type, sourcesOf(type), signal);
const refusal = async (text: string, type: SavedDataType) => {
	const error = await read(text, type).then(
		() => undefined,
		(thrown: Error) => thrown,
	);
	return error?.message;
};
const typeName = (type: SavedDataType) => i18n.t(`saved_data_transfer.types.${type}`);

describe('readSavedDataImport', () => {
	it("takes a group panel's part of an old settings text", async () => {
		const plan = await read(await exportOf('settings'), 'consumables');

		expect(SavedSettings.toJson(plan.rows[0].data as SavedSettings)).toEqual({ consumables: { flaskId: 111, foodId: 222 } });
	});

	it('takes each group its own part of an old settings text', async () => {
		const text = await exportOf('settings');
		const [character, buffs] = await Promise.all([read(text, 'character'), read(text, 'buffs')]);

		expect((character.rows[0].data as SavedSettings).race).toBe(Race.RaceHuman);
		expect((character.rows[0].data as SavedSettings).consumables).toEqual(ConsumesSpec.create({ swapMhImbueId: 333 }));
		expect((buffs.rows[0].data as SavedSettings).raidBuffs?.arcaneBrilliance).toBe(true);
		expect((buffs.rows[0].data as SavedSettings).race).toBe(Race.RaceUnknown);
	});

	it("keeps only the group's fields of a group text that holds more", async () => {
		const plan = await read(await exportOf('consumables'), 'consumables');

		expect(SavedSettings.toJson(plan.rows[0].data as SavedSettings)).toEqual({ consumables: { flaskId: 111, foodId: 222 } });
	});

	// An old entry states its age only by the version of its swap's bonus stats.
	it("brings an old text's consumables to today's fields, and its stones to both weapon sets", async () => {
		const old = {
			enableItemSwap: true,
			itemSwap: { prepullBonusStats: { apiVersion: 15 } },
			consumables: { potId: 22838, mhImbueId: 29453, scrollAgi: true, superSapper: true },
		};
		const text = await encodeSavedData({ type: 'settings', spec: 'SpecHunter', entries: { Raid: old } });
		const [character, consumables] = await Promise.all([read(text, 'character'), read(text, 'consumables')]);

		expect((character.rows[0].data as SavedSettings).consumables).toEqual(ConsumesSpec.create({ swapMhImbueId: 23529 }));
		expect((consumables.rows[0].data as SavedSettings).consumables).toEqual(
			ConsumesSpec.create({ offensivePotId: 22838, mhImbueId: 23529, extraIds: [27498, 23827] }),
		);
	});

	it('refuses a settings text in the gear panel', async () => {
		expect(await refusal(await exportOf('settings'), 'gear')).toBe(
			i18n.t('saved_data_transfer.refused.wrong_type', { found: typeName('settings'), wanted: typeName('gear') }),
		);
	});

	it('refuses a consumables text in the buffs panel', async () => {
		expect(await refusal(await exportOf('consumables'), 'buffs')).toBe(
			i18n.t('saved_data_transfer.refused.wrong_type', { found: typeName('consumables'), wanted: typeName('buffs') }),
		);
	});

	it('refuses a character text of another spec', async () => {
		expect(await refusal(await exportOf('character', 'SpecMage'), 'character')).toContain(
			i18n.t('saved_data_transfer.refused.other_spec', { spec: specFullName(Spec.SpecMage) }),
		);
	});
});
