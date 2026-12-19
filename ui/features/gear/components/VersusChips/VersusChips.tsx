import type { VersusEffect } from '@generated/proto/api';
import type { Target } from '@generated/proto/common';
import type { UIItem } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { translateMobType } from '@i18n/localization';
import { useSim } from '@sim/context/SimHostContext';
import { usePlayerStore } from '@sim/hooks/usePlayerStore';
import { Pill } from '@ui-kit/Pill';
import { Tooltip, tooltipAnchorProps } from '@ui-kit/Tooltip';
import { Fragment, useId } from 'react';
import { useStore } from 'zustand';

import { itemVersusChips, namesVersus, VERSUS_TONES, type VersusChip, versusEffectFactor, versusStatLines } from '../../model/versus_state';

const valueLines = (chip: VersusChip, item: UIItem, versusEffects: ReadonlyArray<VersusEffect>): Array<string> => {
	const stats = (item.scalingOptions[0]?.mobTypeStats ?? []).filter(entry => entry.mobTypes.includes(chip.mobType)).map(entry => entry.stats);
	const effects = versusEffects.filter(effect => effect.itemId === item.id && effect.mobTypes.includes(chip.mobType));
	return [...stats.flatMap(versusStatLines), ...effects.map(versusEffectFactor)];
};

const reasonLine = (chip: VersusChip, targets: ReadonlyArray<Target>): string => {
	if (chip.state === 'partial') return i18n.t('gear_tab.versus.active_some', { matched: chip.matched, total: chip.total });
	if (!targets.length) return i18n.t('gear_tab.versus.no_targets');
	if (targets.length === 1) {
		return i18n.t(`gear_tab.versus.${chip.state === 'on' ? 'active_target' : 'inactive_target'}`, { target: translateMobType(targets[0].mobType) });
	}
	if (chip.state === 'on') return i18n.t('gear_tab.versus.active_targets', { count: targets.length });
	const listed = targets.map((target, index) => i18n.t('gear_tab.versus.target', { name: translateMobType(target.mobType), number: index + 1 })).join(', ');
	return i18n.t('gear_tab.versus.inactive_targets', { targets: listed });
};

export interface VersusChipsViewProps {
	item: UIItem;
	targets: ReadonlyArray<Target>;
	/** The sim's factors for the worn items, matched to `item` by id; an item not worn has none. */
	versusEffects: ReadonlyArray<VersusEffect>;
}

export const VersusChipsView = ({ item, targets, versusEffects }: VersusChipsViewProps) => {
	const tooltipId = useId();
	const chips = itemVersusChips(item, targets);
	if (!chips.length) return null;

	return (
		<span className="relative z-1 flex flex-wrap gap-1">
			{chips.map((chip, index) => {
				const id = `${tooltipId}-${index}`;
				const name = translateMobType(chip.mobType);
				const values = valueLines(chip, item, versusEffects);
				const reason = reasonLine(chip, targets);
				return (
					<Fragment key={chip.mobType}>
						<Pill
							tone={VERSUS_TONES[chip.state]}
							size="xs"
							rounded="xs"
							tabIndex={0}
							className="ui-versus-chip cursor-pointer"
							data-state={chip.state}
							aria-describedby={`${id}-text`}
							testId="gear-versus-chip"
							{...tooltipAnchorProps(id)}>
							{chip.state === 'partial' ? i18n.t('gear_tab.versus.partial', { name, matched: chip.matched, total: chip.total }) : name}
						</Pill>
						<span id={`${id}-text`} className="sr-only">
							{[...values, reason].join('. ')}
						</span>
						<Tooltip
							id={id}
							align="start"
							content={
								<div className="flex flex-col gap-1">
									<span className="font-semibold">{i18n.t('sidebar.character_stats.versus.against', { target: name })}</span>
									{values.map((line, at) => (
										<span key={at}>{line}</span>
									))}
									<span className="text-muted">{reason}</span>
								</div>
							}
						/>
					</Fragment>
				);
			})}
		</span>
	);
};

export interface VersusChipsProps {
	item: UIItem;
}

const ConnectedVersusChips = ({ item }: VersusChipsProps) => {
	const sim = useSim();
	const targets = useStore(sim.store, state => state.encounter.targets);
	const versusEffects = usePlayerStore('currentStats').versusEffects ?? [];
	return <VersusChipsView item={item} targets={targets} versusEffects={versusEffects} />;
};

// The check comes before the store reads, so an item naming nothing adds no subscription to a gear cell or list row.
export const VersusChips = ({ item }: VersusChipsProps) => (namesVersus(item) ? <ConnectedVersusChips item={item} /> : null);
