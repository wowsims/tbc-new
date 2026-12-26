import { formatEncounterDuration } from '@features/encounter/model/encounter_list';
import i18n from '@i18n/config';
import type { BulkEncounterResults } from '@sim/bulk/types';
import type { Gear } from '@sim/proto/gear';
import { formatDeltaText, formatToNumber } from '@sim/utils/format';
import { Dialog } from '@ui-kit/Dialog';
import { useMemo } from 'react';

import { useBulkResults } from '../../hooks/useBulkResults';
import { encounterLabel } from '../../model/builds/encounters';
import { gearSetupLabel } from '../../model/builds/gear_setups';
import { rotationLabel } from '../../model/builds/rotations';
import { settingsLabel } from '../../model/builds/settings_entries';
import { talentsLabel } from '../../model/builds/talents';
import { changedEnchantLabels, changedItemLabels, compareMatrix, type GainTint, type MatrixCell } from '../../model/results/compare';
import { formatBulkDps, formatBulkPct } from '../../model/results/format';
import { metricLabel } from '../../model/run/metric';
import { BulkCompareTable, type BulkCompareTableProps } from '../BulkCompareTable';
import { addedGemLabels } from '../BulkGemLine';

const t = (key: string, options: Record<string, unknown> = {}) => i18n.t(`bulk_tab.compare.${key}`, options);

const currentLabel = () => i18n.t('bulk_tab.results.current');

const currentGearLabel = () => i18n.t('bulk_tab.results.current_gear');

const shortLabel = (number: number) => t('short_set', { number });

const differenceText = ({ result }: MatrixCell, entry: BulkEncounterResults): string =>
	formatDeltaText(entry.results.originalGearResults.dpsMetrics.avg, result.dpsMetrics.avg, 2, undefined, true).text;

// The rank and the ranked metric with the fight-to-fight spread, the ± the sim results card shows, then the difference
// from the reference: the current gear, or the encounter's best set when the batch did not sim the current setup. The
// cell's own percentage of the reference's value follows, unless that value is 0.
const cellTooltip = (cell: MatrixCell, entry: BulkEncounterResults): string => {
	const { result, rank, gainPct } = cell;
	const { avg, stdev } = result.dpsMetrics;
	const dps = formatBulkDps(avg);
	const metric = metricLabel(entry.results.metric);
	const spread = t('readout_spread', { spread: formatToNumber(stdev, { maximumFractionDigits: 0 }) });
	if (rank === null) return `${t('readout_current', { dps, metric })} ${spread}`;
	const pct = gainPct === null ? '' : ` (${formatBulkPct(gainPct)})`;
	return `${t('readout_rank', { rank, dps, metric })} ${spread} · ${differenceText(cell, entry)}${pct}`;
};

// A set that changes no item (current gear under another talent setup) says so, as the result rows do.
const changesOf = (gear: Gear, current: Gear): string[] => {
	const changed = changedItemLabels(gear, current);
	return changed.length ? changed : [i18n.t('bulk_tab.results.gear_unchanged')];
};

const tableProps = (entries: readonly BulkEncounterResults[]): BulkCompareTableProps => {
	const { columns, rows, current } = compareMatrix(entries);
	const tints = rows.flatMap(row => row.cells.flatMap(cell => cell?.tint ?? []));
	return {
		// The column gives the length alone. The variation is on the encounter list.
		columns: columns.map(entry => ({
			label: encounterLabel(entry),
			length: formatEncounterDuration({ duration: entry.duration, durationVariation: null }),
		})),
		// A Builds set, which carries its settings, is named by every part of its build. A Gear-mode set is named by its
		// items.
		rows: rows.map(({ key, set, talents, rotation, settings, cells }) => ({
			key,
			label: set ? shortLabel(set.number) : currentLabel(),
			talents: settings ? talentsLabel(talents) : null,
			rotation: settings ? rotationLabel(rotation) : null,
			settings: settings ? settingsLabel(settings) : null,
			gear: !set ? currentGearLabel() : set.gearSetup ? gearSetupLabel(set.gearSetup) : null,
			bundle: set?.gearSetup?.bundle ?? null,
			changes: !set?.gearSetup && set && current ? changesOf(set.gear, current) : [],
			enchants: set ? changedEnchantLabels(set) : [],
			// Against the gear the enchants are read against, or the current gear for a set with no gear setup.
			gems: set ? addedGemLabels(set.gear, set.gearSetup?.gearSetGear ?? current) : [],
			cells: cells.map(
				(cell, index) =>
					cell && {
						gain: cell.gainPct === null ? differenceText(cell, columns[index]) : formatBulkPct(cell.gainPct),
						dps: formatBulkDps(cell.result.dpsMetrics.avg),
						tint: cell.tint,
						best: cell.best,
						tooltip: cellTooltip(cell, columns[index]),
					},
			),
		})),
		legend: { lowTint: Math.min(0, ...tints) as GainTint, highTint: Math.max(0, ...tints) as GainTint },
		builds: rows.some(row => row.settings !== null),
		againstBest: entries[0]?.results.referenceIsCurrent === false,
	};
};

// The dialog's popup mounts this on open, so the comparison is built only while the dialog shows.
const BulkCompareBody = ({ entries }: { entries: readonly BulkEncounterResults[] }) => {
	const table = useMemo(() => tableProps(entries), [entries]);
	return <BulkCompareTable {...table} />;
};

export interface BulkCompareDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

export const BulkCompareDialog = ({ open, onOpenChange }: BulkCompareDialogProps) => {
	const entries = useBulkResults();

	return (
		<Dialog open={open} onOpenChange={onOpenChange} size="full" scrollContents title={t('title')} testId="bulk-compare-dialog">
			{entries && <BulkCompareBody entries={entries} />}
		</Dialog>
	);
};
