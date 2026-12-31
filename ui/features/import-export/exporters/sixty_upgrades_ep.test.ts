import { PseudoStat, Stat } from '@generated/proto/common';
import { Stats } from '@sim/proto/stats';
import { describe, expect, it } from 'vitest';

import { SIXTY_UPGRADES_EP_EXPORTER } from './sixty_upgrades_ep';

const exportFor = (weights: Stats) =>
	SIXTY_UPGRADES_EP_EXPORTER.getData(
		{ player: { getEpWeights: () => weights, getEquippedItem: () => null, getPlayerSpec: () => ({ friendlyName: 'Arms' }) } } as any,
		{} as any,
	);

describe('SIXTY_UPGRADES_EP_EXPORTER', () => {
	it('links to the TBC EP import', () => {
		expect(exportFor(new Stats().withStat(Stat.StatStrength, 1))).toBe(
			'https://sixtyupgrades.com/tbc/ep/import?name=Arms%20WoWSims%20Weights&strength=1.000',
		);
	});

	it('sends melee and spell ratings apart, each per rating point', () => {
		const url = exportFor(
			new Stats()
				.withStat(Stat.StatMeleeHitRating, 1.3)
				.withStat(Stat.StatSpellHitRating, 0.9)
				.withStat(Stat.StatMeleeCritRating, 0.7)
				.withStat(Stat.StatSpellHasteRating, 0.4),
		);
		expect(url).toContain('&hitRating=1.300');
		expect(url).toContain('&spellHitRating=0.900');
		expect(url).toContain('&critRating=0.700');
		expect(url).toContain('&spellHasteRating=0.400');
	});

	it('adds ranged attack power to attack power, which the import has one name for', () => {
		expect(exportFor(new Stats().withStat(Stat.StatAttackPower, 1).withStat(Stat.StatRangedAttackPower, 0.5))).toContain('&attackPower=1.500');
	});

	it('leaves out weights of zero and stats the import has no name for', () => {
		const url = exportFor(
			new Stats()
				.withStat(Stat.StatFeralAttackPower, 1)
				.withPseudoStat(PseudoStat.PseudoStatOffHandDps, 1)
				.withPseudoStat(PseudoStat.PseudoStatMainHandDps, 2),
		);
		expect(url).toBe('https://sixtyupgrades.com/tbc/ep/import?name=Arms%20WoWSims%20Weights&dps=2.000');
	});
});
