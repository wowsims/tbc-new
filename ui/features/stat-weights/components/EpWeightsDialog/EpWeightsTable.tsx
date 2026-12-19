import type { StatWeightsResult } from '@generated/proto/api';
import type { DisplayMetrics } from '@sim/hooks/useDisplayMetrics';
import type { Player } from '@sim/player/player';
import type { Stats, UnitStat } from '@sim/proto/stats';
import type { StatWeightActionSettings } from '@sim/settings/stat_weight_settings';
import clsx from 'clsx';

import type { EpStatSet } from '../../model/ep_unit_stats';
import { isEpStat } from '../../model/ep_unit_stats';
import { EpRatiosRow } from './EpRatiosRow';
import { EpWeightsHeader } from './EpWeightsHeader';
import { StatWeightRow } from './StatWeightRow';
import type { EpColumn, StatsType } from './types';

export interface EpWeightsTableProps {
	columns: EpColumn[];
	stats: UnitStat[];
	statsType: StatsType;
	result: StatWeightsResult | null;
	/** The stats the result weighed. The other rows show none of it. */
	weighed?: EpStatSet;
	epRatios: number[];
	epWeights: Stats;
	settings: StatWeightActionSettings;
	player: Player<any>;
	epStatSet: EpStatSet;
	/** A reference stat is weighed whatever the saved exclusions say, and its include toggle is locked on. */
	isReferenceStat: (stat: UnitStat) => boolean;
	onComputeEp: () => void;
	showThreatMetrics: boolean;
	showEpRatios: boolean;
	displayMetrics: DisplayMetrics;
	// The Update column picks which stats a calculation writes; a gear planner has no calculation.
	showUpdateColumn?: boolean;
}

export const EpWeightsTable = ({
	columns,
	stats,
	statsType,
	result,
	weighed,
	epRatios,
	epWeights,
	settings,
	player,
	epStatSet,
	isReferenceStat,
	onComputeEp,
	showThreatMetrics,
	showEpRatios,
	displayMetrics,
	showUpdateColumn = true,
}: EpWeightsTableProps) => (
	<div data-testid="results-ep-table-container" className="relative flex-1 overflow-y-auto">
		<table
			data-testid="results-ep-table"
			className={clsx('w-full', showThreatMetrics && 'max-lg:pr-0', `stats-type-${statsType}`)}
			data-stats-type={statsType}>
			<thead>
				<EpWeightsHeader columns={columns} showThreatMetrics={showThreatMetrics} showUpdateColumn={showUpdateColumn} />
				{showEpRatios && <EpRatiosRow columns={columns} player={player} onComputeEp={onComputeEp} showThreatMetrics={showThreatMetrics} />}
			</thead>
			<tbody>
				{stats.map(stat => (
					<StatWeightRow
						key={stat.getFullName(player.getClass())}
						stat={stat}
						result={weighed && isEpStat(stat, weighed) ? result : null}
						epRatios={epRatios}
						epWeights={epWeights}
						settings={settings}
						player={player}
						isReferenceStat={isReferenceStat}
						includable={isEpStat(stat, epStatSet)}
						showThreatMetrics={showThreatMetrics}
						displayMetrics={displayMetrics}
						showUpdateColumn={showUpdateColumn}
					/>
				))}
			</tbody>
		</table>
	</div>
);
