import { Player as PlayerProto } from '@generated/proto/api';
import { Stat } from '@generated/proto/common';
import { IndividualSimSettings, SimSettings } from '@generated/proto/ui';
import { staleTargetInputsFixture } from '@testing/sim/target_inputs';
import { describe, expect, it } from 'vitest';

import { CURRENT_API_VERSION } from '../constants/other';
import { SimSettingCategories } from '../constants/sim_settings';
import type { Player } from '../player/player';
import { Stats } from '../proto/stats';
import type { Sim } from '../sim';
import {
	applyIndividualSimSettings,
	type IndividualSimSerializationContext,
	individualSimSettingsCategories,
	individualSimSettingsToProto,
} from './serialization';

type RefStatKind = 'dpsRefStat' | 'healRefStat' | 'tankRefStat';

// The UI settings category of the envelope only reaches these members of the player and the sim.
const context = (refStats: Partial<Record<RefStatKind, Stat>>): IndividualSimSerializationContext => {
	const held = { ...refStats };
	const player = {
		toProto: () => PlayerProto.create(),
		fromProto: () => {},
		getPlayerSpec: () => ({ isTankSpec: true, isHealingSpec: false }),
		getEpWeights: () => new Stats(),
		setEpWeights: () => {},
		getEpRatios: () => [1],
		getDefaultEpRatios: () => [1],
		setEpRatios: () => {},
		getRefStat: (kind: RefStatKind) => held[kind],
		setRefStat: (kind: RefStatKind, stat: Stat | undefined) => (held[kind] = stat),
	} as unknown as Player<any>;
	const sim = { toProto: () => SimSettings.create(), fromProto: () => {}, applyDefaults: () => {} } as unknown as Sim;
	return { player, sim, defaultEpWeights: new Stats() };
};

const UI = [SimSettingCategories.UISettings];

// Saved settings and links go through JSON and binary, so each round trip takes both.
const roundTrips = (settings: IndividualSimSettings) => [
	IndividualSimSettings.fromJsonString(IndividualSimSettings.toJsonString(settings)),
	IndividualSimSettings.fromBinary(IndividualSimSettings.toBinary(settings)),
];

describe('EP reference stats in the settings envelope', () => {
	// Strength is the Stat enum's zero, so without its flag a chosen Strength read as no ref stat and the player kept
	// the one it had (Stamina for a Protection Warrior).
	it('keeps a chosen Strength through a save and a load', () => {
		const saved = individualSimSettingsToProto(context({ tankRefStat: Stat.StatStrength, dpsRefStat: Stat.StatAgility }), UI);
		expect(saved.hasTankRefStat).toBe(true);
		expect(saved.hasDpsRefStat).toBe(true);
		expect(saved.hasHealRefStat).toBe(false);

		for (const settings of roundTrips(saved)) {
			const ctx = context({ tankRefStat: Stat.StatStamina });
			applyIndividualSimSettings(ctx, settings, UI);
			expect(ctx.player.getRefStat('tankRefStat')).toBe(Stat.StatStrength);
			expect(ctx.player.getRefStat('dpsRefStat')).toBe(Stat.StatAgility);
		}
	});

	it('loads an envelope saved before the flags as before: no ref stat keeps the player’s, any other stat is taken', () => {
		const old = IndividualSimSettings.create({ apiVersion: CURRENT_API_VERSION, player: PlayerProto.create(), settings: SimSettings.create() });

		for (const settings of roundTrips(old)) {
			const ctx = context({ tankRefStat: Stat.StatStamina });
			applyIndividualSimSettings(ctx, settings, UI);
			expect(ctx.player.getRefStat('tankRefStat')).toBe(Stat.StatStamina);
		}

		old.tankRefStat = Stat.StatArmor;
		for (const settings of roundTrips(old)) {
			const ctx = context({ tankRefStat: Stat.StatStamina });
			applyIndividualSimSettings(ctx, settings, UI);
			expect(ctx.player.getRefStat('tankRefStat')).toBe(Stat.StatArmor);
		}
	});

	it('reads an old envelope from its JSON, which carries no flag fields', () => {
		const json = JSON.stringify({ apiVersion: CURRENT_API_VERSION, player: {}, settings: {}, tankRefStat: 'StatArmor' });
		const ctx = context({ tankRefStat: Stat.StatStamina, dpsRefStat: Stat.StatAgility });
		applyIndividualSimSettings(ctx, IndividualSimSettings.fromJsonString(json), UI);
		expect(ctx.player.getRefStat('tankRefStat')).toBe(Stat.StatArmor);
		expect(ctx.player.getRefStat('dpsRefStat')).toBe(Stat.StatAgility);
	});
});

describe('the encounter in the settings envelope', () => {
	// Saved settings, a pasted JSON and a link all load through here.
	it("gives a boss saved with other inputs the preset's", () => {
		const fixture = staleTargetInputsFixture();
		const encounter = fixture.newEncounter();
		const ctx = context({});
		(ctx.sim as unknown as { encounter: typeof encounter }).encounter = encounter;

		applyIndividualSimSettings(ctx, IndividualSimSettings.create({ player: PlayerProto.create(), encounter: fixture.staleEncounter() }), [
			SimSettingCategories.Encounter,
		]);

		fixture.expectRepaired(encounter);
	});
});

describe('individualSimSettingsCategories', () => {
	it('names the batch only for settings that carry one, which an export from before it does not', () => {
		const old = IndividualSimSettings.fromJsonString('{"apiVersion":1,"player":{"equipment":{}},"settings":{}}');
		expect(old.batch).toBeUndefined();
		expect(individualSimSettingsCategories(old)).toEqual([SimSettingCategories.Gear, SimSettingCategories.UISettings]);

		old.batch = {};
		expect(individualSimSettingsCategories(old)).toContain(SimSettingCategories.Batch);
	});
});
