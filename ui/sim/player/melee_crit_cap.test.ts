// Pins what the client-side melee crit cap formula shows for four sheets the sim computes with the P1
// presets against a level 73 target, before the sim works the cap out itself. The inputs are the sheets'
// final melee crit, melee hit and expertise rating.
import { Class, PseudoStat, Spec, Stat } from '@generated/proto/common';
import { Stats } from '@sim/proto/stats';
import { describe, expect, it } from 'vitest';

import { Player } from './player';

interface Sheet {
	playerClass: Class;
	spec: Spec;
	crit: number;
	hit: number;
	expertiseRating: number;
	elementalDevastation?: number;
}

const FURY_WARRIOR: Sheet = {
	playerClass: Class.ClassWarrior,
	spec: Spec.SpecDpsWarrior,
	crit: 25.928430706054463,
	hit: 6.087804016847237,
	expertiseRating: 0,
};
const ENHANCEMENT: Sheet = {
	playerClass: Class.ClassShaman,
	spec: Spec.SpecEnhancementShaman,
	crit: 19.404198635154003,
	hit: 18.00487677491987,
	expertiseRating: 39.71154,
	elementalDevastation: 3,
};
const ROGUE: Sheet = { playerClass: Class.ClassRogue, spec: Spec.SpecRogue, crit: 22.951951233874393, hit: 23.770729051945647, expertiseRating: 73.13462 };

const critCapInfo = (sheet: Sheet, { inFront = false, debuffHit = 0, debuffCrit = 0 } = {}) => {
	const pseudoStats: Array<number> = [];
	pseudoStats[PseudoStat.PseudoStatMeleeCritPercent] = sheet.crit;
	pseudoStats[PseudoStat.PseudoStatMeleeHitPercent] = sheet.hit;
	const stats: Array<number> = [];
	stats[Stat.StatExpertiseRating] = sheet.expertiseRating;
	return Player.prototype.getMeleeCritCapInfo.call({
		slice: () => ({ currentStats: { finalStats: { stats, pseudoStats } } }),
		getDebuffStats: () =>
			new Stats().withPseudoStat(PseudoStat.PseudoStatMeleeHitPercent, debuffHit).withPseudoStat(PseudoStat.PseudoStatMeleeCritPercent, debuffCrit),
		sim: { encounter: { primaryTarget: { level: 73 } } },
		// Every sheet here dual wields.
		getGear: () => ({ getEquippedItem: () => ({ item: { weaponSpeed: 1.5 } }) }),
		getClass: () => sheet.playerClass,
		getInFrontOfTarget: () => inFront,
		getSpec: () => sheet.spec,
		getTalents: () => ({ elementalDevastation: sheet.elementalDevastation ?? 0 }),
	} as unknown as Player<any>);
};

interface Pinned {
	remainingMeleeHitCap: number;
	remainingExpertiseCap: number;
	specSpecificOffset: number;
	baseCritCap: number;
	playerCritCapDelta: number;
}

describe('Player.getMeleeCritCapInfo against a level 73 target', () => {
	it.each<[string, Sheet, { inFront?: boolean; debuffHit?: number; debuffCrit?: number }, Pinned]>([
		[
			'a dual-wield Fury warrior behind, on the one-hand hit cap',
			FURY_WARRIOR,
			{},
			{
				remainingMeleeHitCap: 2.9121959831527633,
				remainingExpertiseCap: 6.5,
				specSpecificOffset: 0,
				baseCritCap: 71.38780401684724,
				playerCritCapDelta: -45.45937331079278,
			},
		],
		[
			'an Enhancement shaman with 3/3 Elemental Devastation behind',
			ENHANCEMENT,
			{},
			{
				remainingMeleeHitCap: 9.995123225080128,
				remainingExpertiseCap: 3.98170741606186,
				specSpecificOffset: 9,
				baseCritCap: 57.82316935885801,
				playerCritCapDelta: -38.41897072370401,
			},
		],
		[
			'a dual-wield rogue behind',
			ROGUE,
			{},
			{
				remainingMeleeHitCap: 4.229270948054353,
				remainingExpertiseCap: 1.8621951912433028,
				specSpecificOffset: 0,
				baseCritCap: 74.70853386070235,
				playerCritCapDelta: -51.75658262682795,
			},
		],
		[
			'a dual-wield rogue in front',
			ROGUE,
			{ inFront: true },
			{
				remainingMeleeHitCap: 4.229270948054353,
				remainingExpertiseCap: 11.224390382486604,
				specSpecificOffset: 0,
				baseCritCap: 65.34633866945904,
				playerCritCapDelta: -42.39438743558465,
			},
		],
		[
			'a dual-wield rogue behind with Improved Faerie Fire and Improved Seal of the Crusader',
			ROGUE,
			{ debuffHit: 3, debuffCrit: 3 },
			{
				remainingMeleeHitCap: 1.2292709480543529,
				remainingExpertiseCap: 1.8621951912433028,
				specSpecificOffset: 0,
				baseCritCap: 77.70853386070235,
				playerCritCapDelta: -51.75658262682795,
			},
		],
	])('%s', (_name, sheet, options, pinned) => {
		const info = critCapInfo(sheet, options);
		expect(info.glancing).toBe(24);
		expect(info.suppression).toBe(4.8);
		for (const [field, value] of Object.entries(pinned)) expect(info[field as keyof Pinned]).toBeCloseTo(value, 9);
	});
});
