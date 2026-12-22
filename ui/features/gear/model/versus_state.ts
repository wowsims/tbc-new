import { type VersusEffect, VersusEffectKind } from '@generated/proto/api';
import { MobType, type Stat, type Target } from '@generated/proto/common';
import type { UIItem } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { translateMobType, translateStat } from '@i18n/localization';
import { signedStatAmount } from '@sim/proto/stats';
import type { PillTone } from '@ui-kit/Pill';

/** `partial` when some targets match and others do not. */
export type VersusState = 'on' | 'partial' | 'off';

export const VERSUS_TONES: Record<VersusState, PillTone> = { on: 'positive', partial: 'warning', off: 'neutral' };

/** `aria-pressed` of a chip that toggles its condition. */
export const VERSUS_PRESSED: Record<VersusState, boolean | 'mixed'> = { on: true, partial: 'mixed', off: false };

export interface VersusMatch {
	state: VersusState;
	matched: number;
	total: number;
}

export interface VersusChip extends VersusMatch {
	kind: 'mobType';
	value: MobType;
}

/** What a chip is about, without how the encounter matches it. */
export type VersusCondition = Pick<VersusChip, 'kind' | 'value'>;

export const conditionName = ({ value }: VersusCondition): string => translateMobType(value);

/** What a click on the chip does: a partial match is completed, a full one is cleared. */
export const toggleHint = (condition: VersusCondition, state: VersusState): string =>
	i18n.t(`gear_tab.versus.${state === 'on' ? 'click_clear' : 'click_set_targets'}`, { name: conditionName(condition) });

// Zero matched is `off` whatever the total, so an encounter with no targets reads as `off`.
const countMatch = (matched: number, total: number): VersusMatch => ({
	state: matched === 0 ? 'off' : matched === total ? 'on' : 'partial',
	matched,
	total,
});

/** A target of `MobTypeUnknown` never matches. */
export const mobTypeState = (mobType: MobType, targets: ReadonlyArray<Target>): VersusMatch =>
	countMatch(mobType === MobType.MobTypeUnknown ? 0 : targets.filter(target => target.mobType === mobType).length, targets.length);

export const namesVersus = (item: UIItem): boolean => item.mobTypes.length > 0;

export const itemVersusChips = (item: UIItem, targets: ReadonlyArray<Target>): Array<VersusChip> =>
	item.mobTypes.map(value => ({ kind: 'mobType', value, ...mobTypeState(value, targets) }));

export const chipLabel = (chip: VersusChip) => {
	const name = conditionName(chip);
	return chip.state === 'partial' ? i18n.t('gear_tab.versus.partial', { name, matched: chip.matched, total: chip.total }) : name;
};

const EFFECT_KEYS: Record<VersusEffectKind, string> = {
	[VersusEffectKind.VersusEffectKindDamage]: 'effect_damage',
	[VersusEffectKind.VersusEffectKindRestore]: 'effect_restore',
	[VersusEffectKind.VersusEffectKindProcChance]: 'effect_proc_chance',
	[VersusEffectKind.VersusEffectKindCritChance]: 'effect_crit_chance',
	[VersusEffectKind.VersusEffectKindProcOnly]: 'effect_proc_only',
	[VersusEffectKind.VersusEffectKindDuration]: 'effect_duration',
	[VersusEffectKind.VersusEffectKindEffect]: 'effect_amount',
	[VersusEffectKind.VersusEffectKindFlatHeal]: 'effect_flat_heal',
	[VersusEffectKind.VersusEffectKindHitsNeeded]: 'effect_hits_needed',
	[VersusEffectKind.VersusEffectKindStats]: 'effect_stats',
};

/** A factor worded by its `sidebar.character_stats.versus` key, rounded to two decimals. */
export const versusFactorText = (key: string, multiplier: number, amount = 0): string =>
	i18n.t(`sidebar.character_stats.versus.${key}`, { factor: Number(multiplier.toFixed(2)), amount: Number(amount.toFixed(2)) });

/** Each stat as "+35 Spell Damage". */
export const versusStatLines = (stats: { [key: number]: number }): Array<string> =>
	Object.entries(stats).map(([key, amount]) => {
		const stat = Number(key) as Stat;
		return `${signedStatAmount(stat, amount)} ${translateStat(stat)}`;
	});

export const versusEffectFactor = (effect: VersusEffect): string =>
	effect.kind === VersusEffectKind.VersusEffectKindStats
		? i18n.t('sidebar.character_stats.versus.effect_stats', { stats: versusStatLines(effect.stats).join(', ') })
		: versusFactorText(EFFECT_KEYS[effect.kind], effect.multiplier, effect.amount);
