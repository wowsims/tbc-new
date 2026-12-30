import {
	ConsumesSpec,
	Debuffs,
	HealingModel,
	IndividualBuffs,
	ItemSwap,
	PartyBuffs,
	Profession,
	Race,
	RaidBuffs,
	ShattrathFaction,
} from '@generated/proto/common';
import { Hunter } from '@generated/proto/hunter';
import { SavedSettings } from '@generated/proto/ui';
import { DpsWarrior_Options } from '@generated/proto/warrior';
import { type FieldInfo, type IMessageType, normalizeFieldInfo, ScalarType } from '@protobuf-ts/runtime';
import type { PresetSettings } from '@sim/presets/types';
import { fakeHost } from '@testing/sim/fake_host';
import { describe, expect, it } from 'vitest';

import { groupOf, groupRecord, mergeSettings, presetsOfGroup, savedGroupStorageKey, SETTINGS_GROUPS } from './settings_groups';

const WHOLE = SavedSettings.create({
	race: Race.RaceOrc,
	professions: [Profession.Engineering],
	shattFaction: ShattrathFaction.ShattrathFactionScryer,
	enableItemSwap: true,
	itemSwap: ItemSwap.create(),
	reactionTimeMs: 150,
	reactionTimeMaxMs: 350,
	channelClipDelayMs: 50,
	channelClipDelayMaxMs: 90,
	inFrontOfTarget: true,
	distanceFromTarget: 25,
	darkIntentUptime: 1,
	challengeMode: true,
	spec: { oneofKind: 'hunter', hunter: Hunter.create() },
	consumables: ConsumesSpec.create({ flaskId: 13510 }),
	raidBuffs: RaidBuffs.create(),
	partyBuffs: PartyBuffs.create(),
	playerBuffs: IndividualBuffs.create(),
	debuffs: Debuffs.create(),
	healingModel: HealingModel.create({ hps: 800 }),
});

const split = (whole: SavedSettings) => ({
	character: groupOf(whole, 'character'),
	consumables: groupOf(whole, 'consumables'),
	buffs: groupOf(whole, 'buffs'),
});

type AnyMessageType = IMessageType<any>;

// `field` alone, at a value that differs from the one it reads as when unset. A message inside itself stays empty.
const filledField = (field: FieldInfo, inside: AnyMessageType[] = []): Record<string, unknown> => {
	const { localName, oneof } = normalizeFieldInfo(field);
	const valueOf = () => {
		if (field.kind === 'message') return inside.includes(field.T()) ? field.T().create() : filled(field.T(), inside);
		if (field.kind === 'scalar' && field.T === ScalarType.BOOL) return true;
		return field.kind === 'scalar' && field.T === ScalarType.STRING ? 'x' : 1;
	};
	const value = field.kind !== 'map' && field.repeat ? [valueOf()] : valueOf();
	return oneof ? { [oneof]: { oneofKind: localName, [localName]: value } } : { [localName]: value };
};
const filled = (type: AnyMessageType, inside: AnyMessageType[] = []) =>
	type.create(Object.assign({}, ...type.fields.map(field => filledField(field, [...inside, type]))));

const writesAnything = <T extends object>(type: IMessageType<T>, message: T) => Object.keys(type.toJson(message) as object).length > 0;

// These two walk the protos, so a field one of them gains fails here until a group holds it.
describe('every field of a saved entry', () => {
	it('belongs to exactly one group, but the healing model to none and the consumables by field', () => {
		for (const field of SavedSettings.fields) {
			const name = normalizeFieldInfo(field).localName;
			if (name === 'consumables') continue;
			const whole = SavedSettings.create(filledField(field));
			const holding = SETTINGS_GROUPS.filter(group => writesAnything(SavedSettings, groupOf(whole, group)));
			expect([name, holding.length]).toEqual([name, name === 'healingModel' ? 0 : 1]);
		}
		for (const field of ConsumesSpec.fields) {
			const name = normalizeFieldInfo(field).localName;
			const whole = SavedSettings.create({ consumables: filledField(field) });
			const holding = SETTINGS_GROUPS.filter(group => writesAnything(ConsumesSpec, groupOf(whole, group).consumables ?? ConsumesSpec.create()));
			expect([name, holding]).toEqual([name, [name.startsWith('swap') ? 'character' : 'consumables']]);
		}
	});

	it('comes back when the three parts of an entry are merged', () => {
		const whole: SavedSettings = filled(SavedSettings);
		const written = Object.keys(SavedSettings.toJson(whole) as object);
		const plain = SavedSettings.fields.map(normalizeFieldInfo).filter(field => !field.oneof);
		expect(plain.map(field => field.localName).filter(name => !written.includes(name))).toEqual([]);

		const merged = mergeSettings(SavedSettings.create({ healingModel: whole.healingModel }), split(whole));

		expect(SavedSettings.toJson(merged)).toEqual(SavedSettings.toJson(whole));
	});
});

describe('presetsOfGroup', () => {
	const states = (preset: PresetSettings) => groupRecord(group => presetsOfGroup({ settings: [preset] }, group).settings.length > 0);

	it('places a preset in each group whose inputs it states', () => {
		expect(states({ name: 'Race', race: Race.RaceOrc })).toEqual({ character: true, consumables: false, buffs: false });
		expect(states({ name: 'Spec', specOptions: DpsWarrior_Options.create() })).toEqual({ character: true, consumables: false, buffs: false });
		expect(states({ name: 'Player', playerOptions: { distanceFromTarget: 5 } })).toEqual({ character: true, consumables: false, buffs: false });
		expect(states({ name: 'Food', consumables: ConsumesSpec.create({ foodId: 1 }) })).toEqual({ character: false, consumables: true, buffs: false });
		for (const buffs of [{ raidBuffs: RaidBuffs.create() }, { partyBuffs: {} }, { buffs: {} }, { debuffs: Debuffs.create() }]) {
			expect(states({ name: 'Buffs', ...buffs } as PresetSettings)).toEqual({ character: false, consumables: false, buffs: true });
		}
		expect(states({ name: 'Swap oil', consumables: ConsumesSpec.create({ swapOhImbueId: 1 }) })).toEqual({
			character: true,
			consumables: true,
			buffs: false,
		});
		expect(states({ name: 'Empty' })).toEqual({ character: false, consumables: false, buffs: false });
	});
});

describe('settings groups', () => {
	it('gives every field but the healing model to exactly one group', () => {
		const parts = split(WHOLE);
		const merged = mergeSettings(SavedSettings.create(), parts);

		expect(SavedSettings.toJson(merged)).toEqual(SavedSettings.toJson({ ...WHOLE, healingModel: undefined }));
		expect(SavedSettings.toJson(parts.consumables)).toEqual({ consumables: ConsumesSpec.toJson(WHOLE.consumables!) });
		expect(Object.keys(SavedSettings.toJson(parts.buffs) as object).sort()).toEqual(['debuffs', 'partyBuffs', 'playerBuffs', 'raidBuffs']);
		const keys = Object.values(parts).flatMap(part => Object.keys(SavedSettings.toJson(part) as object));
		expect(new Set(keys).size).toBe(keys.length);
	});

	it('keeps the live values of a group that is not given', () => {
		const live = SavedSettings.create({
			race: Race.RaceTroll,
			healingModel: HealingModel.create({ hps: 300 }),
			consumables: ConsumesSpec.create({ foodId: 1 }),
		});
		const merged = mergeSettings(live, { consumables: groupOf(WHOLE, 'consumables') });

		expect(merged.race).toBe(Race.RaceTroll);
		expect(merged.healingModel?.hps).toBe(300);
		expect(merged.consumables?.flaskId).toBe(13510);
		expect(merged.consumables?.foodId).toBe(0);
	});

	describe('swap imbues', () => {
		const SWAP = { swapMhImbueId: 1, swapOhImbueId: 2 };
		const whole = SavedSettings.create({ race: Race.RaceOrc, consumables: ConsumesSpec.create({ flaskId: 13510, mhImbueId: 5, ...SWAP }) });
		const live = SavedSettings.create({
			consumables: ConsumesSpec.create({ foodId: 7, swapMhImbueId: 11, swapOhImbueId: 12 }),
		});

		it('go to the Character part, and the rest of the consumables to the Consumables part', () => {
			const parts = split(whole);

			expect(SavedSettings.toJson(parts.character)).toEqual({ race: 'RaceOrc', consumables: SWAP });
			expect(SavedSettings.toJson(parts.consumables)).toEqual({ consumables: { flaskId: 13510, mhImbueId: 5 } });
			expect(SavedSettings.toJson(parts.buffs)).toEqual({});
			expect(SavedSettings.toJson(mergeSettings(SavedSettings.create(), parts))).toEqual(SavedSettings.toJson(whole));
		});

		it('leave a part without them as it is', () => {
			expect(SavedSettings.toJson(groupOf(WHOLE, 'character'))).not.toHaveProperty('consumables');
			expect(SavedSettings.toJson(groupOf(SavedSettings.create({ race: Race.RaceOrc }), 'consumables'))).toEqual({});
		});

		it('come from a Character part, which keeps the live consumables', () => {
			const merged = mergeSettings(live, { character: groupOf(whole, 'character') });

			expect(ConsumesSpec.toJson(merged.consumables!)).toEqual({ foodId: 7, ...SWAP });
		});

		it('are cleared by a Character part that holds none', () => {
			const merged = mergeSettings(live, { character: groupOf(WHOLE, 'character') });

			expect(ConsumesSpec.toJson(merged.consumables!)).toEqual({ foodId: 7 });
		});

		it('stay live under a Consumables part', () => {
			const merged = mergeSettings(live, { consumables: groupOf(whole, 'consumables') });

			expect(ConsumesSpec.toJson(merged.consumables!)).toEqual({
				...(ConsumesSpec.toJson(live.consumables!) as object),
				foodId: undefined,
				flaskId: 13510,
				mhImbueId: 5,
			});
		});
	});

	it('names a key per group under the spec', () => {
		const host = fakeHost({ getStorageKey: (keyPart: string) => `__spec__${keyPart}` });

		expect(savedGroupStorageKey(host, 'buffs')).toBe(host.getStorageKey('__savedBuffs__'));
	});
});
