import { Player } from '@generated/proto/api';
import { EquipmentSpec, Race } from '@generated/proto/common';
import { IndividualSimSettings } from '@generated/proto/ui';
import { describe, expect, it } from 'vitest';

import { SimSettingCategories } from '../constants/sim_settings';
import { decodeLinkHash, encodeLinkHash, LINK_DEFAULT_CATEGORIES, tryParseUrlLocation } from './sim_links';

const SETTINGS = IndividualSimSettings.create({
	apiVersion: 3,
	player: Player.create({
		name: 'Player',
		race: Race.RaceOrc,
		talentsString: '30305213002-15053105102210501',
		equipment: EquipmentSpec.fromJson({
			items: [{ id: 12640, enchant: 2543 }, { id: 19491 }, { id: 10263, randomSuffix: 12727 }, { id: 22384, enchant: 1900 }],
		}),
	}),
});

// SETTINGS as pako, the deflate library the site shipped before, wrote it: the form every older shared link has.
const PAKO_HASH = '#eJyrYJbymcXMFpCTWJlaxMEuJc/FxvEgSeK9MBcLx+IZjEDe9ACB7clc7Bwf1jFKvOHbxSRrbGBsYGpkaGxgYKRraGpgamxoYGpoYGQEpAwMATrvE2w=';

describe('share link codec', () => {
	it('reads back the settings it wrote', async () => {
		const hash = await encodeLinkHash(IndividualSimSettings.toBinary(SETTINGS));
		const parsed = (await tryParseUrlLocation({ hash: '#' + hash, search: '' }))!;

		expect(IndividualSimSettings.equals(parsed.settings, SETTINGS)).toBe(true);
	});

	it('reads a link the earlier zlib library wrote', async () => {
		const parsed = (await tryParseUrlLocation({ hash: PAKO_HASH, search: '' }))!;

		expect(IndividualSimSettings.equals(parsed.settings, SETTINGS)).toBe(true);
		expect(parsed.settings.player!.equipment!.items).toHaveLength(4);
	});

	it('inflates the earlier hash to the settings bytes', async () => {
		expect(await decodeLinkHash(PAKO_HASH.slice(1))).toEqual(IndividualSimSettings.toBinary(SETTINGS));
	});

	it('loads every category but the UI settings and the batch from a link that names none', async () => {
		const parsed = (await tryParseUrlLocation({ hash: PAKO_HASH, search: '' }))!;

		expect(parsed.categories).toEqual(LINK_DEFAULT_CATEGORIES);
		expect(LINK_DEFAULT_CATEGORIES).toContain(SimSettingCategories.Gear);
		expect(LINK_DEFAULT_CATEGORIES).not.toContain(SimSettingCategories.UISettings);
		expect(LINK_DEFAULT_CATEGORIES).not.toContain(SimSettingCategories.Batch);
	});

	it('returns null for an empty hash', async () => {
		expect(await tryParseUrlLocation({ hash: '', search: '' })).toBeNull();
	});
});
