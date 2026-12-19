import { VersusEffect, VersusEffectKind } from '@generated/proto/api';
import { MobType, MobTypeStats, ScalingItemProperties, Stat, Target } from '@generated/proto/common';
import { UIItem } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { render, screen } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import { VersusChipsView } from './VersusChips';

// Mark of the Champion as db.json has it: 150 attack power against Undead and Demons.
const MARK = UIItem.create({
	id: 23206,
	mobTypes: [MobType.MobTypeDemon, MobType.MobTypeUndead],
	scalingOptions: {
		0: ScalingItemProperties.create({
			mobTypeStats: [
				MobTypeStats.create({ mobTypes: [MobType.MobTypeDemon], stats: { [Stat.StatAttackPower]: 150 } }),
				MobTypeStats.create({ mobTypes: [MobType.MobTypeUndead], stats: { [Stat.StatAttackPower]: 150 } }),
			],
		}),
	},
});

const target = (mobType: MobType) => Target.create({ mobType });

const chips = (item: UIItem, targets: Array<Target>, versusEffects: Array<VersusEffect> = []) => {
	render(<VersusChipsView item={item} targets={targets} versusEffects={versusEffects} />);
	return screen.queryAllByTestId('gear-versus-chip').map(chip => ({
		text: chip.textContent,
		state: chip.dataset.state,
		description: document.getElementById(chip.getAttribute('aria-describedby')!)!.textContent,
	}));
};

// The test setup loads no locale, so the English strings are added to show the names and reasons the chips read.
describe('VersusChipsView', () => {
	beforeAll(() => i18n.addResourceBundle('en', 'translation', english, true, true));
	afterAll(() => i18n.removeResourceBundle('en', 'translation'));

	it('marks each mob type the item names as on, partial or off, with its stats and why', () => {
		expect(chips(MARK, [target(MobType.MobTypeUndead), target(MobType.MobTypeMechanical)])).toEqual([
			{ text: 'Demon', state: 'off', description: '+150 Attack Power. Inactive: targets are Undead (Target 1), Mechanical (Target 2)' },
			{ text: 'Undead 1/2', state: 'partial', description: '+150 Attack Power. Active on 1 of 2 targets' },
		]);
	});

	it('names a lone target, every target and no target', () => {
		expect(chips(MARK, [target(MobType.MobTypeUndead)]).map(chip => chip.description)).toEqual([
			'+150 Attack Power. Inactive: target is Undead',
			'+150 Attack Power. Active: target is Undead',
		]);
		document.body.innerHTML = '';
		expect(chips(MARK, [target(MobType.MobTypeDemon), target(MobType.MobTypeDemon)])[0].description).toBe('+150 Attack Power. Active on all targets (2)');
		document.body.innerHTML = '';
		expect(chips(MARK, [])[0].description).toBe('+150 Attack Power. Inactive: the encounter has no targets');
	});

	it("adds the sim's effects of the worn item, and no other item's", () => {
		const effect = (itemId: number) =>
			VersusEffect.create({
				itemId,
				mobTypes: [MobType.MobTypeUndead],
				kind: VersusEffectKind.VersusEffectKindStats,
				stats: { [Stat.StatAttackPower]: 200 },
			});
		const undead = chips(MARK, [target(MobType.MobTypeUndead)], [effect(23206), effect(1)])[1];

		expect(undead.description).toBe('+150 Attack Power. +200 Attack Power while active. Active: target is Undead');
	});

	it('shows nothing for an item that names no mob type', () => {
		expect(chips(UIItem.create({ id: 1 }), [target(MobType.MobTypeUndead)])).toEqual([]);
	});
});
