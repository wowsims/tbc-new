import { PseudoStat, Stat } from '@generated/proto/common';
import i18n from '@i18n/config';
import { withAverageHitInDps } from '@sim/proto/equipped_item';
import { UnitStat } from '@sim/proto/stats';

import { IMPORT_EXPORT_ICONS } from '../icons';
import type { ExporterDefinition } from './types';

const STAT_NAMES: Record<Stat, string> = {
	[Stat.StatStrength]: 'strength',
	[Stat.StatAgility]: 'agility',
	[Stat.StatStamina]: 'stamina',
	[Stat.StatIntellect]: 'intellect',
	[Stat.StatSpirit]: 'spirit',
	[Stat.StatMP5]: 'mp5',
	[Stat.StatAttackPower]: 'attackPower',
	[Stat.StatExpertiseRating]: 'expertiseRating',
	[Stat.StatMana]: 'mana',
	[Stat.StatArmor]: 'armor',
	[Stat.StatRangedAttackPower]: 'attackPower',
	[Stat.StatDodgeRating]: 'dodgeRating',
	[Stat.StatParryRating]: 'parryRating',
	[Stat.StatHealth]: 'health',
	[Stat.StatBonusArmor]: 'armorBonus',
	[Stat.StatHealingPower]: 'healingPower',
	[Stat.StatSpellDamage]: 'spellDamage',
	[Stat.StatArcaneDamage]: 'arcaneDamage',
	[Stat.StatFireDamage]: 'fireDamage',
	[Stat.StatFrostDamage]: 'frostDamage',
	[Stat.StatHolyDamage]: 'holyDamage',
	[Stat.StatNatureDamage]: 'natureDamage',
	[Stat.StatShadowDamage]: 'shadowDamage',
	[Stat.StatPhysicalDamage]: 'physicalDamage',
	[Stat.StatSpellHitRating]: 'spellHitRating',
	[Stat.StatSpellCritRating]: 'spellCritRating',
	[Stat.StatSpellHasteRating]: 'spellHasteRating',
	[Stat.StatSpellPenetration]: 'spellPenetration',
	[Stat.StatFeralAttackPower]: '',
	[Stat.StatMeleeHitRating]: 'hitRating',
	[Stat.StatMeleeCritRating]: 'critRating',
	[Stat.StatMeleeHasteRating]: 'hasteRating',
	[Stat.StatArmorPenetration]: 'armorPen',
	[Stat.StatDefenseRating]: 'defense',
	[Stat.StatBlockRating]: 'block',
	[Stat.StatBlockValue]: 'blockValueBonus',
	[Stat.StatResilienceRating]: 'resilienceRating',
	[Stat.StatArcaneResistance]: 'arcaneResistance',
	[Stat.StatFireResistance]: 'fireResistance',
	[Stat.StatFrostResistance]: 'frostResistance',
	[Stat.StatNatureResistance]: 'natureResistance',
	[Stat.StatShadowResistance]: 'shadowResistance',
};

const PSEUDO_STAT_NAMES: Partial<Record<PseudoStat, string>> = {
	[PseudoStat.PseudoStatMainHandDps]: 'dps',
	[PseudoStat.PseudoStatRangedDps]: 'rangedDps',
};

const getName = (stat: UnitStat): string => (stat.isStat() ? STAT_NAMES[stat.getStat()] : (PSEUDO_STAT_NAMES[stat.getPseudoStat()] ?? ''));

export const SIXTY_UPGRADES_EP_EXPORTER: ExporterDefinition = {
	title: i18n.t('export.sixty_upgrades_ep.title'),
	icon: IMPORT_EXPORT_ICONS.sixtyUpgrades,
	singleLine: true,
	description: { keys: ['export.sixty_upgrades_ep.description', 'export.sixty_upgrades_ep.instructions'], link: 'https://sixtyupgrades.com/tbc' },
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

			if (namesToWeights[statName]) {
				namesToWeights[statName] += weight;
			} else {
				namesToWeights[statName] = weight;
			}
		});

		return (
			`https://sixtyupgrades.com/tbc/ep/import?name=${encodeURIComponent(`${player.getPlayerSpec().friendlyName} WoWSims Weights`)}` +
			Object.keys(namesToWeights)
				.map(statName => `&${statName}=${namesToWeights[statName].toFixed(3)}`)
				.join('')
		);
	},
};
