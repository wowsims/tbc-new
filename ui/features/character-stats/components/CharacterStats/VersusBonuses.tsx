import { useToggleCondition } from '@features/encounter/hooks/useToggleCondition';
import {
	mobTypeState,
	toggleHint,
	VERSUS_PRESSED,
	VERSUS_TONES,
	versusEffectFactor,
	versusFactorText,
	type VersusCondition,
	type VersusMatch,
	type VersusState,
} from '@features/gear/model/versus_state';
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
import { PillButton } from '@ui-kit/Pill';
import { Tooltip, tooltipAnchorProps } from '@ui-kit/Tooltip';
import { WowheadIcon } from '@ui-kit/WowheadIcon';
import clsx from 'clsx';
import { useEffect, useId, useRef, useState } from 'react';
import { useStore } from 'zustand';

export type VersusBonusSet = Partial<Pick<PlayerStats, 'mobTypeBonuses' | 'versusEffects'>>;

export interface VersusBonusesViewProps {
	bonuses: VersusBonusSet;
	targets: ReadonlyArray<Target>;
	onToggle: (condition: VersusCondition, state: VersusState) => void;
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

const versusGroups = ({ bonuses, targets }: Omit<VersusBonusesViewProps, 'onToggle'>): Array<VersusGroup> => {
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

interface GroupRowsProps {
	group: VersusGroup;
	onToggle: (group: VersusGroup, byPointer: boolean) => void;
}

const GroupRows = ({ group, onToggle }: GroupRowsProps) => {
	const tooltipId = useId();
	const { state } = group.match;
	const name = translateMobType(group.mobType);
	const hint = toggleHint({ kind: 'mobType', value: group.mobType }, state);
	return (
		<tbody className="ui-character-stats-versus-group" data-state={state} data-testid="character-stats-versus-group">
			<tr className="ui-character-stats-row">
				<th scope="rowgroup" colSpan={2} className="ui-character-stats-label font-semibold">
					<span className="flex items-center justify-between gap-2">
						{name}
						<PillButton
							tone={VERSUS_TONES[state]}
							size="xs"
							rounded="xs"
							className="shrink-0 whitespace-nowrap"
							aria-label={`${name}: ${stateText(group)}`}
							aria-description={hint}
							aria-pressed={VERSUS_PRESSED[state]}
							// A key press is a click with no detail.
							onClick={event => onToggle(group, event.detail > 0)}
							testId="character-stats-versus-state"
							{...tooltipAnchorProps(tooltipId)}>
							{stateText(group)}
						</PillButton>
						<Tooltip id={tooltipId} staysOnClick content={hint} />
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
};

/** The sheet's versus section, as tbody groups for the sheet's own table: a title, the active groups, then the inactive ones behind a toggle. */
export const VersusBonusesView = (props: VersusBonusesViewProps) => {
	const [showInactive, setShowInactive] = useState(false);
	// The inactive groups as they were at a click, so the pill and its tooltip stay under the pointer until it leaves the table.
	const [heldInactive, setHeldInactive] = useState<ReadonlyArray<string>>();
	const titleRef = useRef<HTMLTableSectionElement>(null);
	const groups = versusGroups(props);
	const hasGroups = groups.length > 0;

	// The groups are rows of the sheet's table, which this view does not render, so it listens on that table.
	useEffect(() => {
		const table = titleRef.current?.closest('table');
		if (!table) return;
		const release = () => setHeldInactive(undefined);
		table.addEventListener('mouseleave', release);
		return () => table.removeEventListener('mouseleave', release);
	}, [hasGroups]);

	if (!hasGroups) return null;
	const isInactive = (group: VersusGroup) => (heldInactive ? heldInactive.includes(group.key) : group.match.state === 'off');
	const inactive = groups.filter(isInactive);
	const toggle: GroupRowsProps['onToggle'] = ({ mobType, match: { state } }, byPointer) => {
		if (byPointer) setHeldInactive(inactive.map(({ key }) => key));
		// A cleared group moves to the inactive ones, which open so its pill stays in view.
		if (state === 'on') setShowInactive(true);
		props.onToggle({ kind: 'mobType', value: mobType }, state);
	};
	const rows = (group: VersusGroup) => <GroupRows key={group.key} group={group} onToggle={toggle} />;

	return (
		<>
			{/* One keyed list, so a pill keeps the focus when its group moves between the halves. */}
			{[
				<tbody key="title" ref={titleRef} data-testid="character-stats-group-versus">
					<tr className="ui-character-stats-row">
						<th colSpan={2} className="ui-character-stats-label font-bold">
							{i18n.t('sidebar.character_stats.versus.title')}
						</th>
					</tr>
				</tbody>,
				...groups.filter(group => !isInactive(group)).map(rows),
				inactive.length > 0 && (
					<tbody key="inactive">
						<tr className="ui-character-stats-row">
							<td colSpan={2} className="ui-character-stats-label">
								<Button
									variant="unstyled"
									className="flex w-full cursor-pointer items-center justify-between gap-1 text-muted hover:text-link-hover"
									aria-expanded={showInactive}
									data-testid="character-stats-versus-inactive"
									onClick={() => setShowInactive(!showInactive)}>
									{i18n.t('sidebar.character_stats.versus.inactive', { count: inactive.length })}
									<Icon name="chevron-down" fixedWidth className={clsx('transition-transform duration-150', !showInactive && '-rotate-90')} />
								</Button>
							</td>
						</tr>
					</tbody>
				),
				...(showInactive ? inactive.map(rows) : []),
			]}
		</>
	);
};

export const VersusBonuses = () => {
	const sim = useSim();
	const targets = useStore(sim.store, state => state.encounter.targets);
	const bonuses = usePlayerStore('currentStats');
	const toggle = useToggleCondition();
	return <VersusBonusesView bonuses={bonuses} targets={targets} onToggle={toggle} />;
};
