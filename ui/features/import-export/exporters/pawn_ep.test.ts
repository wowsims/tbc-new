import { PseudoStat, Stat } from '@generated/proto/common';
import { Stats } from '@sim/proto/stats';
import { describe, expect, it } from 'vitest';

import { PAWN_EP_EXPORTER } from './pawn_ep';

const exportFor = (weights: Stats, weaponSpeed?: number) =>
	PAWN_EP_EXPORTER.getData(
		{
			player: {
				getEpWeights: () => weights,
				getEquippedItem: () => (weaponSpeed ? { item: { weaponSpeed } } : null),
				getPlayerSpec: () => ({ friendlyName: 'Warlock' }),
				getPlayerClass: () => ({ friendlyName: 'Warlock' }),
			},
		} as any,
		{} as any,
	);

describe('PAWN_EP_EXPORTER', () => {
	it('writes a Pawn scale tag with the class and each weight', () => {
		expect(exportFor(new Stats().withStat(Stat.StatSpellDamage, 1).withStat(Stat.StatIntellect, 0.158))).toBe(
			'( Pawn: v1: "Warlock WoWSims Weights": Class=Warlock,Intellect=0.158,SpellDamage=1.000 )',
		);
	});

	// Pawn's own scale keys. TBC Pawn keeps melee and spell ratings apart, and reads a plain "hit rating" line as melee.
	it.each([
		[Stat.StatArcaneDamage, 'ArcaneSpellDamage'],
		[Stat.StatFireDamage, 'FireSpellDamage'],
		[Stat.StatFrostDamage, 'FrostSpellDamage'],
		[Stat.StatHolyDamage, 'HolySpellDamage'],
		[Stat.StatNatureDamage, 'NatureSpellDamage'],
		[Stat.StatShadowDamage, 'ShadowSpellDamage'],
		[Stat.StatSpellPenetration, 'SpellPenetration'],
		[Stat.StatHealingPower, 'Healing'],
		[Stat.StatSpellHitRating, 'SpellHitRating'],
		[Stat.StatSpellCritRating, 'SpellCritRating'],
		[Stat.StatSpellHasteRating, 'SpellHasteRating'],
		[Stat.StatMeleeHitRating, 'HitRating'],
		[Stat.StatMeleeCritRating, 'CritRating'],
		[Stat.StatMeleeHasteRating, 'HasteRating'],
		[Stat.StatFeralAttackPower, 'FeralAp'],
		[Stat.StatArmorPenetration, 'ArmorPenetration'],
		[Stat.StatDefenseRating, 'DefenseRating'],
		[Stat.StatBlockRating, 'BlockRating'],
		[Stat.StatBlockValue, 'BlockValue'],
		[Stat.StatResilienceRating, 'ResilienceRating'],
		[Stat.StatArcaneResistance, 'ArcaneResist'],
		[Stat.StatFireResistance, 'FireResist'],
		[Stat.StatFrostResistance, 'FrostResist'],
		[Stat.StatNatureResistance, 'NatureResist'],
		[Stat.StatShadowResistance, 'ShadowResist'],
	])('writes stat %i as Pawn key %s', (stat, name) => {
		expect(exportFor(new Stats().withStat(stat, 0.58))).toContain(`,${name}=0.580`);
	});

	// An item's "+X Attack Power" grants as much ranged attack power, and Pawn scores that line as Ap alone.
	it('adds ranged attack power into Ap and writes it alone as Rap', () => {
		const tag = exportFor(new Stats().withStat(Stat.StatAttackPower, 1).withStat(Stat.StatRangedAttackPower, 0.5));
		expect(tag).toContain('Ap=1.500');
		expect(tag).toContain('Rap=0.500');
	});

	// Pawn scores every melee weapon at MeleeDps and an off-hand weapon at OffHandDps on top.
	it('writes the off-hand weapon weight as its difference from the main-hand one', () => {
		const tag = exportFor(new Stats().withPseudoStat(PseudoStat.PseudoStatMainHandDps, 3).withPseudoStat(PseudoStat.PseudoStatOffHandDps, 1.25));
		expect(tag).toContain('MeleeDps=3.000');
		expect(tag).toContain('OffHandDps=-1.750');
	});

	// Pawn weighs a weapon by its DPS alone, so a point of DPS carries what it adds to each hit of the worn weapon.
	it('folds the average hit weight into the DPS weight at the speed of the worn weapon', () => {
		const weights = new Stats().withPseudoStat(PseudoStat.PseudoStatRangedDps, 1).withPseudoStat(PseudoStat.PseudoStatRangedAverageHit, 0.5);
		expect(exportFor(weights, 3)).toContain('RangedDps=2.500');
		expect(exportFor(weights)).toContain('RangedDps=1.000');
	});

	it('leaves out stats Pawn has no key for, and Health and Mana, which Pawn drops on import', () => {
		const tag = exportFor(
			new Stats()
				.withStat(Stat.StatSpellDamage, 1)
				.withStat(Stat.StatBonusArmor, 1)
				.withStat(Stat.StatPhysicalDamage, 1)
				.withStat(Stat.StatHealth, 1)
				.withStat(Stat.StatMana, 1),
		);
		expect(tag).toBe('( Pawn: v1: "Warlock WoWSims Weights": Class=Warlock,SpellDamage=1.000 )');
	});
});
