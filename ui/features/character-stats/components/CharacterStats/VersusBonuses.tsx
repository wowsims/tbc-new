import { mobTypeState, VERSUS_TONES, versusEffectFactor, versusFactorText, type VersusMatch } from '@features/gear/model/versus_state';
import type { MobTypeBonusSource, PlayerStats, VersusEffect } from '@generated/proto/api';
import type { MobType, Stat, Target } from '@generated/proto/common';
import i18n from '@i18n/config';
import { translateMobType, translateStat } from '@i18n/localization';
import { useSim } from '@sim/context/SimHostContext';
import { usePlayerStore } from '@sim/hooks/usePlayerStore';
import { ActionId } from '@sim/proto/action_id';
import { signedStatAmount } from '@sim/proto/stats';
import { Button } from '@ui-kit/Button';
import { useActionId } from '@ui-kit/hooks/useActionId';
import { Icon } from '@ui-kit/Icon';
import { Pill } from '@ui-kit/Pill';
import { WowheadIcon } from '@ui-kit/WowheadIcon';
import clsx from 'clsx';
import { useState } from 'react';
import { useStore } from 'zustand';

export type VersusBonusSet = Partial<Pick<PlayerStats, 'mobTypeBonuses' | 'versusEffects'>>;

export interface VersusBonusesViewProps {
	bonuses: VersusBonusSet;
	targets: ReadonlyArray<Target>;
}

interface VersusLine {
	key: string;
	actionId: ActionId;
	/** The name shown in place of the source's own. */
	label?: string;
	/** What the line gives, one entry per stat or factor. */
	values: Array<string>;
}

interface VersusGroup {
	key: string;
	mobType: MobType;
	match: VersusMatch;
	lines: Array<VersusLine>;
}

const stateText = ({ match }: VersusGroup) =>
	match.state === 'partial'
		? i18n.t('sidebar.character_stats.versus.state_partial', { matched: match.matched, total: match.total })
		: i18n.t(`sidebar.character_stats.versus.state_${match.state}`);

const statEntries = (stats: { [key: number]: number }): Array<[Stat, number]> => Object.entries(stats).map(([key, value]) => [Number(key) as Stat, value]);

const factorValues = (key: string, multiplier: number): Array<string> => (Math.abs(multiplier - 1) < 1e-9 ? [] : [versusFactorText(key, multiplier)]);

const sourceLines = (sources: Array<MobTypeBonusSource>): Array<VersusLine> =>
	sources.map(source => {
		const actionId = ActionId.fromProto(source.actionId!);
		return {
			key: `source-${actionId.equalityKey()}`,
			actionId,
			values: [
				...statEntries(source.stats).map(([stat, value]) =>
					i18n.t('sidebar.character_stats.versus.stat', { amount: signedStatAmount(stat, value), stat: translateStat(stat) }),
				),
				...factorValues('effect_damage', source.damageMultiplier),
				...factorValues('effect_crit_damage', source.critDamageMultiplier),
			],
		};
	});

// One line per source, an item or the spell of a set bonus, an enchant or a consumable, with each effect it has.
const effectLines = (effects: Array<VersusEffect>): Array<VersusLine> => {
	const lines = new Map<string, VersusLine>();
	for (const effect of effects) {
		const actionId = ActionId.fromProto(effect.source!);
		const key = `effect-${actionId.equalityKey()}`;
		const line = lines.get(key) ?? { key, actionId, label: effect.itemName || undefined, values: [] };
		line.values.push(versusEffectFactor(effect));
		lines.set(key, line);
	}
	return [...lines.values()];
};

const versusGroups = ({ bonuses, targets }: VersusBonusesViewProps): Array<VersusGroup> => {
	const mobTypeBonuses = bonuses.mobTypeBonuses ?? [];
	const versusEffects = bonuses.versusEffects ?? [];
	const mobTypes = [...new Set([...mobTypeBonuses.map(entry => entry.mobType), ...versusEffects.flatMap(effect => effect.mobTypes)])].sort((a, b) => a - b);
	return mobTypes.map(mobType => ({
		key: `mob-type-${mobType}`,
		mobType,
		match: mobTypeState(mobType, targets),
		lines: [
			...sourceLines(mobTypeBonuses.find(entry => entry.mobType === mobType)?.sources ?? []),
			...effectLines(versusEffects.filter(effect => effect.mobTypes.includes(mobType))),
		],
	}));
};

const SourceLabel = ({ actionId, label }: { actionId: ActionId; label?: string }) => {
	const { iconUrl, name } = useActionId(actionId);
	return (
		<>
			<WowheadIcon as="div" className="size-4 flex-none border border-border" testId="character-stats-versus-source-icon" iconUrl={iconUrl} />
			{label ?? name}
		</>
	);
};

const GroupRows = ({ group }: { group: VersusGroup }) => (
	<tbody className="ui-character-stats-versus-group" data-state={group.match.state} data-testid="character-stats-versus-group">
		<tr className="ui-character-stats-row">
			<th scope="rowgroup" colSpan={2} className="ui-character-stats-label font-semibold">
				<span className="flex items-center justify-between gap-2">
					{translateMobType(group.mobType)}
					<Pill
						tone={VERSUS_TONES[group.match.state]}
						size="xs"
						rounded="xs"
						className="shrink-0 whitespace-nowrap"
						testId="character-stats-versus-state">
						{stateText(group)}
					</Pill>
				</span>
			</th>
		</tr>
		{group.lines.map(line => (
			// One cell per line, so a long value widens its own line and not the whole table's value column.
			<tr key={line.key} className="ui-character-stats-row ui-character-stats-versus-line">
				<td colSpan={2}>
					{/* A value too long to sit beside its source wraps below it, right aligned, so the source keeps one line. */}
					<span className="flex flex-wrap items-start gap-x-2">
						<span className="ui-character-stats-label flex min-w-0 items-center gap-2">
							<SourceLabel actionId={line.actionId} label={line.label} />
						</span>
						<span className="ui-character-stats-value ml-auto shrink-0 text-right">
							{line.values.map(value => (
								<span key={value} className="block whitespace-nowrap">
									{value}
								</span>
							))}
						</span>
					</span>
				</td>
			</tr>
		))}
	</tbody>
);

/** The sheet's versus section, as tbody groups for the sheet's own table: a title, the active groups, then the inactive ones behind a toggle. */
export const VersusBonusesView = (props: VersusBonusesViewProps) => {
	const [showInactive, setShowInactive] = useState(false);
	const groups = versusGroups(props);
	if (!groups.length) return null;
	const inactive = groups.filter(group => group.match.state === 'off');

	return (
		<>
			<tbody data-testid="character-stats-group-versus">
				<tr className="ui-character-stats-row">
					<th colSpan={2} className="ui-character-stats-label font-bold">
						{i18n.t('sidebar.character_stats.versus.title')}
					</th>
				</tr>
			</tbody>
			{groups
				.filter(group => group.match.state !== 'off')
				.map(group => (
					<GroupRows key={group.key} group={group} />
				))}
			{inactive.length > 0 && (
				<tbody>
					<tr className="ui-character-stats-row">
						<td colSpan={2} className="ui-character-stats-label">
							<Button
								variant="unstyled"
								className="flex w-full cursor-pointer items-center justify-between gap-1 text-muted hover:text-link-hover"
								aria-expanded={showInactive}
								data-testid="character-stats-versus-inactive"
								onClick={() => setShowInactive(!showInactive)}>
								{i18n.t('sidebar.character_stats.versus.inactive', { count: inactive.length })}
								<Icon name="chevron-down" className={clsx('fa-fw transition-transform duration-150', !showInactive && '-rotate-90')} />
							</Button>
						</td>
					</tr>
				</tbody>
			)}
			{showInactive && inactive.map(group => <GroupRows key={group.key} group={group} />)}
		</>
	);
};

export const VersusBonuses = () => {
	const sim = useSim();
	const targets = useStore(sim.store, state => state.encounter.targets);
	const bonuses = usePlayerStore('currentStats');
	return <VersusBonusesView bonuses={bonuses} targets={targets} />;
};
