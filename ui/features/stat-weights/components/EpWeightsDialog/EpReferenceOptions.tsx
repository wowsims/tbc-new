import { ConnectedChoiceField } from '@features/inputs/components/ConnectedChoiceField';
import { Stat } from '@generated/proto/common';
import i18n from '@i18n/config';
import { usePlayer, useSpecConfig } from '@sim/context/SimHostContext';
import type { DisplayMetrics } from '@sim/hooks/useDisplayMetrics';
import type { Player } from '@sim/player/player';
import { useMemo } from 'react';

import { statName } from './utils';

export interface EpReferenceOptionsProps {
	dpsEpStats: Stat[];
	epReferenceStat: Stat;
	dpsReferenceStat: Stat;
	displayMetrics: DisplayMetrics;
}

type Reference = {
	id: string;
	shown: boolean;
	label: string;
	values: { name: string; value: Stat }[];
	getValue: (player: Player<any>) => Stat;
	setValue: (player: Player<any>, value: Stat) => void;
};

const choices = (stats: Stat[]) => stats.map(stat => ({ name: statName(stat), value: stat }));

export const EpReferenceOptions = ({ dpsEpStats, epReferenceStat, dpsReferenceStat, displayMetrics }: EpReferenceOptionsProps) => {
	const player = usePlayer();
	const specEpStats = useSpecConfig().epStats;

	const references = useMemo(() => {
		const all: Reference[] = [
			{
				id: 'ep-ref-stat-damage',
				shown: displayMetrics.damage || displayMetrics.threat,
				label: i18n.t('sidebar.buttons.stat_weights.modal.dps_tps_reference'),
				values: choices(dpsEpStats),
				getValue: subject => subject.getRefStat('dpsRefStat') ?? dpsReferenceStat,
				setValue: (subject, value) => subject.setRefStat('dpsRefStat', value),
			},
			{
				id: 'ep-ref-stat-healing',
				shown: displayMetrics.healing,
				label: i18n.t('sidebar.buttons.stat_weights.modal.healing_reference'),
				values: choices(specEpStats),
				getValue: subject => subject.getRefStat('healRefStat') ?? epReferenceStat,
				setValue: (subject, value) => subject.setRefStat('healRefStat', value),
			},
			{
				id: 'ep-ref-stat-threat',
				shown: displayMetrics.threat,
				label: i18n.t('sidebar.buttons.stat_weights.modal.mitigation_reference'),
				values: choices(specEpStats),
				getValue: subject => subject.getRefStat('tankRefStat') ?? Stat.StatArmor,
				setValue: (subject, value) => subject.setRefStat('tankRefStat', value),
			},
		];
		return all.filter(reference => reference.shown);
	}, [dpsEpStats, specEpStats, epReferenceStat, dpsReferenceStat, displayMetrics]);

	return (
		<div data-testid="ep-reference-options" className="[&_.ui-field-label]:font-bold">
			<div className="ui-ep-weights-settings-grid">
				{references.map(reference => (
					<ConnectedChoiceField
						key={reference.id}
						modObject={player}
						config={{
							id: reference.id,
							label: reference.label,
							values: reference.values,
							storeField: 'epRefStat',
							getValue: reference.getValue,
							setValue: reference.setValue,
						}}
						testId="ref-stat-select"
					/>
				))}
			</div>
			<p className="mt-1 mb-0 text-muted">{i18n.t('sidebar.buttons.stat_weights.modal.reference_description')}</p>
		</div>
	);
};
