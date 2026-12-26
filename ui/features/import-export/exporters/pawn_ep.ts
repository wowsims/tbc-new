import { PseudoStat, Stat } from '@generated/proto/common';
import i18n from '@i18n/config';
import { withAverageHitInDps } from '@sim/proto/equipped_item';
import { UnitStat } from '@sim/proto/stats';

import { IMPORT_EXPORT_ICONS } from '../icons';
import type { ExporterDefinition } from './types';

// Pawn's scale keys. An empty name is a stat Pawn has no key for: Pawn reads armor only as Armor and drops Health and Mana
// on import. TBC Pawn keeps melee and spell ratings apart and reads a plain "hit rating" item line as melee, as the sim does.
const STAT_NAMES: Record<Stat, string> = {
	[Stat.StatStrength]: 'Strength',
	[Stat.StatAgility]: 'Agility',
	[Stat.StatStamina]: 'Stamina',
	[Stat.StatIntellect]: 'Intellect',
	[Stat.StatSpirit]: 'Spirit',
	[Stat.StatMP5]: 'Mp5',
	[Stat.StatAttackPower]: 'Ap',
	[Stat.StatExpertiseRating]: 'ExpertiseRating',
	[Stat.StatMana]: '',
	[Stat.StatArmor]: 'Armor',
	[Stat.StatRangedAttackPower]: 'Rap',
	[Stat.StatDodgeRating]: 'DodgeRating',
	[Stat.StatParryRating]: 'ParryRating',
	[Stat.StatHealth]: '',
	[Stat.StatBonusArmor]: '',
	[Stat.StatHealingPower]: 'Healing',
	[Stat.StatSpellDamage]: 'SpellDamage',
	[Stat.StatArcaneDamage]: 'ArcaneSpellDamage',
	[Stat.StatFireDamage]: 'FireSpellDamage',
	[Stat.StatFrostDamage]: 'FrostSpellDamage',
	[Stat.StatHolyDamage]: 'HolySpellDamage',
	[Stat.StatNatureDamage]: 'NatureSpellDamage',
	[Stat.StatShadowDamage]: 'ShadowSpellDamage',
	[Stat.StatPhysicalDamage]: '',
	[Stat.StatSpellHitRating]: 'SpellHitRating',
	[Stat.StatSpellCritRating]: 'SpellCritRating',
	[Stat.StatSpellHasteRating]: 'SpellHasteRating',
	[Stat.StatSpellPenetration]: 'SpellPenetration',
	[Stat.StatFeralAttackPower]: 'FeralAp',
	[Stat.StatMeleeHitRating]: 'HitRating',
	[Stat.StatMeleeCritRating]: 'CritRating',
	[Stat.StatMeleeHasteRating]: 'HasteRating',
	[Stat.StatArmorPenetration]: 'ArmorPenetration',
	[Stat.StatDefenseRating]: 'DefenseRating',
	[Stat.StatBlockRating]: 'BlockRating',
	[Stat.StatBlockValue]: 'BlockValue',
	[Stat.StatResilienceRating]: 'ResilienceRating',
	[Stat.StatArcaneResistance]: 'ArcaneResist',
	[Stat.StatFireResistance]: 'FireResist',
	[Stat.StatFrostResistance]: 'FrostResist',
	[Stat.StatNatureResistance]: 'NatureResist',
	[Stat.StatShadowResistance]: 'ShadowResist',
};

const PSEUDO_STAT_NAMES: Partial<Record<PseudoStat, string>> = {
	[PseudoStat.PseudoStatMainHandDps]: 'MeleeDps',
	[PseudoStat.PseudoStatRangedDps]: 'RangedDps',
};

const getName = (stat: UnitStat): string => (stat.isStat() ? STAT_NAMES[stat.getStat()] : (PSEUDO_STAT_NAMES[stat.getPseudoStat()] ?? ''));

export const PAWN_EP_EXPORTER: ExporterDefinition = {
	title: i18n.t('export.pawn_ep.title'),
	icon: IMPORT_EXPORT_ICONS.pawn,
	singleLine: true,
	description: { keys: ['export.pawn_ep.description', 'export.pawn_ep.instructions'], link: 'https://www.curseforge.com/wow/addons/pawn' },
	allowDownload: true,
	getData: host => {
		const player = host.player;
		const epValues = withAverageHitInDps(player.getEpWeights(), slot => player.getEquippedItem(slot)?.item.weaponSpeed ?? 0);
		const allUnitStats = UnitStat.getAll();

		const namesToWeights: Record<string, number> = {};
		allUnitStats.forEach(stat => {
			const statName = getName(stat);
			const weight = epValues.getUnitStat(stat);
			if (weight == 0 || statName == '') {
				return;
			}
			namesToWeights[statName] = weight;
		});
		// Pawn scores an item's "+X Attack Power" line as Ap alone, and that item grants as much ranged attack power, so the ranged weight goes into Ap as well as Rap.
		if (namesToWeights.Rap) {
			namesToWeights.Ap = (namesToWeights.Ap ?? 0) + namesToWeights.Rap;
		}
		// Pawn scores every melee weapon at MeleeDps and an off-hand weapon at OffHandDps on top, so OffHandDps holds what the off-hand weight differs by.
		const offHandDps = epValues.getPseudoStat(PseudoStat.PseudoStatOffHandDps);
		if (offHandDps != 0) {
			namesToWeights.OffHandDps = offHandDps - (namesToWeights.MeleeDps ?? 0);
		}

		return (
			`( Pawn: v1: "${player.getPlayerSpec().friendlyName} WoWSims Weights": Class=${player.getPlayerClass().friendlyName},` +
			Object.keys(namesToWeights)
				.map(statName => `${statName}=${namesToWeights[statName].toFixed(3)}`)
				.join(',') +
			' )'
		);
	},
};
