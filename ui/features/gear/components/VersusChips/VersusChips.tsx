import { useToggleMobType } from '@features/encounter/hooks/useToggleMobType';
import type { VersusEffect } from '@generated/proto/api';
import type { MobType, Target } from '@generated/proto/common';
import type { UIItem } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { translateMobType } from '@i18n/localization';
import { useSim } from '@sim/context/SimHostContext';
import { usePlayerStore } from '@sim/hooks/usePlayerStore';
import { PillButton } from '@ui-kit/Pill';
import { Tooltip, tooltipAnchorProps } from '@ui-kit/Tooltip';
import { Fragment, useId, useState } from 'react';
import { useStore } from 'zustand';

import { hasHover } from '../../../../shared/pointer';
import {
	itemVersusChips,
	namesVersus,
	toggleHint,
	VERSUS_PRESSED,
	VERSUS_TONES,
	type VersusChip,
	versusEffectFactor,
	type VersusState,
	versusStatLines,
} from '../../model/versus_state';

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
	onToggle: (mobType: MobType, state: VersusState) => void;
}

export const VersusChipsView = ({ item, targets, versusEffects, onToggle }: VersusChipsViewProps) => {
	const tooltipId = useId();
	const [openId, setOpenId] = useState<string>();
	const chips = itemVersusChips(item, targets);
	if (!chips.length) return null;

	return (
		<span className="relative z-1 flex flex-wrap gap-1">
			{chips.map((chip, index) => {
				const id = `${tooltipId}-${index}`;
				const name = translateMobType(chip.mobType);
				const values = valueLines(chip, item, versusEffects);
				const reason = reasonLine(chip, targets);
				const hint = toggleHint(chip.mobType, chip.state);
				return (
					<Fragment key={chip.mobType}>
						<PillButton
							tone={VERSUS_TONES[chip.state]}
							size="xs"
							rounded="xs"
							className="ui-versus-chip"
							aria-pressed={VERSUS_PRESSED[chip.state]}
							// A tap opens the tooltip, so without hover only a tap on the open chip toggles.
							onClick={() => (hasHover() || openId === id) && onToggle(chip.mobType, chip.state)}
							data-state={chip.state}
							aria-describedby={`${id}-text`}
							testId="gear-versus-chip"
							{...tooltipAnchorProps(id)}>
							{chip.state === 'partial' ? i18n.t('gear_tab.versus.partial', { name, matched: chip.matched, total: chip.total }) : name}
						</PillButton>
						<span id={`${id}-text`} className="sr-only">
							{[...values, reason, hint].join('. ')}
						</span>
						<Tooltip
							id={id}
							align="start"
							staysOnClick
							onOpenChange={open => setOpenId(current => (open ? id : current === id ? undefined : current))}
							content={
								<div className="flex flex-col gap-1">
									<span className="font-semibold">{i18n.t('sidebar.character_stats.versus.against', { target: name })}</span>
									{values.map((line, at) => (
										<span key={at}>{line}</span>
									))}
									<span className="text-muted">{reason}</span>
									<span className="text-muted">{hint}</span>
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
	const toggle = useToggleMobType();
	return <VersusChipsView item={item} targets={targets} versusEffects={versusEffects} onToggle={toggle} />;
};

// The check comes before the store reads, so an item naming nothing adds no subscription to a gear cell or list row.
export const VersusChips = ({ item }: VersusChipsProps) => (namesVersus(item) ? <ConnectedVersusChips item={item} /> : null);
