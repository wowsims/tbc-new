import { TristateEffect } from '@generated/proto/common';
import { IndividualSimSettings } from '@generated/proto/ui';
import { describe, expect, it } from 'vitest';

import { fromJsonLenient, fromJsonStringLenient } from './lenient_json';

// A saved rotation casting an APL placeholder the protos do not list, beside one they do.
const savedSettings = JSON.stringify({
	player: {
		rotation: {
			priorityList: [
				{ action: { castSpell: { spellId: { otherId: 'OtherActionRetiredPlaceholder' } } } },
				{ action: { castSpell: { spellId: { spellId: 15208 } } } },
			],
		},
	},
});

describe('fromJsonStringLenient', () => {
	it('drops an unknown enum name in a oneof, so the settings still write to binary', () => {
		const settings = fromJsonStringLenient(IndividualSimSettings, savedSettings);

		expect(() => IndividualSimSettings.toBinary(settings)).not.toThrow();
		const [retired, kept] = settings.player!.rotation!.priorityList;
		expect(retired.action?.action.oneofKind === 'castSpell' && retired.action.action.castSpell.spellId?.rawId).toEqual({ oneofKind: undefined });
		expect(kept.action?.action.oneofKind === 'castSpell' && kept.action.action.castSpell.spellId?.rawId).toEqual({ oneofKind: 'spellId', spellId: 15208 });
	});

	it('reads the same JSON as protobuf-ts does when every name is known', () => {
		const known = savedSettings.replace('OtherActionRetiredPlaceholder', 'OtherActionPotion');

		expect(fromJsonStringLenient(IndividualSimSettings, known)).toEqual(IndividualSimSettings.fromJsonString(known));
	});

	it('reads a bool saved in a TristateEffect field as Missing or Regular', () => {
		const settings = fromJsonStringLenient(
			IndividualSimSettings,
			'{"debuffs":{"faerieFire":true,"exposeArmor":false,"misery":true},"player":{"name":"Saved"}}',
		);

		expect(settings.debuffs?.faerieFire).toBe(TristateEffect.TristateEffectRegular);
		expect(settings.debuffs?.exposeArmor).toBe(TristateEffect.TristateEffectMissing);
		expect(settings.debuffs?.misery).toBe(true);
		expect(settings.player?.name).toBe('Saved');
	});

	// The field was a bool until April 2026, and true was the talented seal.
	it('reads the old Improved Seal of the Crusader bool as Improved', () => {
		const crusader = (saved: boolean) =>
			fromJsonStringLenient(IndividualSimSettings, `{"debuffs":{"improvedSealOfTheCrusader":${saved}}}`).debuffs?.improvedSealOfTheCrusader;

		expect(crusader(true)).toBe(TristateEffect.TristateEffectImproved);
		expect(crusader(false)).toBe(TristateEffect.TristateEffectMissing);
	});

	it('leaves the JSON it was handed untouched', () => {
		const saved = { debuffs: { improvedSealOfTheCrusader: true } };

		fromJsonLenient(IndividualSimSettings, saved);

		expect(saved.debuffs.improvedSealOfTheCrusader).toBe(true);
	});
});
