import { formatEncounterDuration } from '@features/encounter/model/encounter_list';
import i18n from '@i18n/config';
import type { BulkEncounterResults } from '@sim/bulk/types';
import type { Gear } from '@sim/proto/gear';
import { formatDeltaText, formatToNumber, formatToPercent } from '@sim/utils/format';
import { Dialog } from '@ui-kit/Dialog';
import { Tooltip, tooltipAnchorProps } from '@ui-kit/Tooltip';
import clsx from 'clsx';
import { useId, useMemo } from 'react';

import { useBulkResults } from '../../hooks/useBulkResults';
import { encounterLabel } from '../../model/builds/encounters';
import { gearSetupLabel } from '../../model/builds/gear_setups';
import { rotationLabel } from '../../model/builds/rotations';
import { settingsLabel } from '../../model/builds/settings_entries';
import { talentsLabel } from '../../model/builds/talents';
import { changedItemLabels, compareMatrix, type GainTint, type MatrixCell } from '../../model/results/compare';
import { formatBulkDps } from '../../model/results/format';
import { type BulkSetupLabels, BulkSetupLines } from '../BulkSetupLabel';

const t = (key: string, options: Record<string, unknown> = {}) => i18n.t(`bulk_tab.compare.${key}`, options);

// A diverging scale on the result rows' gain and loss tones, neutral next to no change. The loss tone is the darker, so
// its steps run deeper. The darkest of either keeps the foreground text readable.
const TINT_CLASSES: Record<GainTint, string> = {
	[-5]: 'bg-danger/50',
	[-4]: 'bg-danger/40',
	[-3]: 'bg-danger/30',
	[-2]: 'bg-danger/20',
	[-1]: 'bg-danger/10',
	0: 'bg-white/5',
	1: 'bg-success/8',
	2: 'bg-success/16',
	3: 'bg-success/24',
	4: 'bg-success/32',
	5: 'bg-success/40',
};
const TINTS: GainTint[] = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5];

const gainLabel = (gainPct: number | null) =>
	gainPct === null ? '' : formatToPercent(gainPct, { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' });

// The rank and DPS with the fight-to-fight spread, the ± the sim results card shows, then the gain over the reference:
// the current gear, or the encounter's best set when the batch did not sim the current setup. The percentage is the
// cell's own, of the reference's DPS.
const cellTooltip = ({ result, rank, gainPct }: MatrixCell, entry: BulkEncounterResults): string => {
	const base = entry.results.originalGearResults.dpsMetrics;
	const { avg, stdev } = result.dpsMetrics;
	const dps = formatBulkDps(avg);
	const metric = i18n.t('sidebar.results.metrics.dps.label');
	const spread = t('readout_spread', { spread: formatToNumber(stdev, { maximumFractionDigits: 0 }) });
	if (rank === null) return `${t('readout_current', { dps, metric })} ${spread}`;
	return `${t('readout_rank', { rank, dps, metric })} ${spread} · ${formatDeltaText(base.avg, avg, 2, undefined, true).text}${gainPct === null ? '' : ` (${gainLabel(gainPct)})`}`;
};

// A set that changes no item (current gear under another talent setup) says so, as the result rows do.
const changesOf = (gear: Gear, current: Gear): string[] => {
	const changed = changedItemLabels(gear, current);
	return changed.length ? changed : [i18n.t('bulk_tab.results.gear_unchanged')];
};

interface CompareRow {
	key: string;
	label: string;
	parts: BulkSetupLabels;
	bundle: string | null;
	changes: readonly string[];
	cells: ReadonlyArray<{ gain: string; dps: string; tint: GainTint; best: boolean; tooltip: string } | null>;
}

const tableOf = (entries: readonly BulkEncounterResults[]) => {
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
		rows: rows.map(({ key, set, talents, rotation, settings, cells }): CompareRow => ({
			key,
			label: set ? t('short_set', { number: set.number }) : i18n.t('bulk_tab.results.current'),
			parts: {
				gear: !set ? i18n.t('bulk_tab.results.current_gear') : set.gearSetup ? gearSetupLabel(set.gearSetup) : null,
				talents: settings ? talentsLabel(talents) : null,
				rotation: settings ? rotationLabel(rotation) : null,
				settings: settings ? settingsLabel(settings) : null,
			},
			bundle: set?.gearSetup?.bundle ?? null,
			changes: !set?.gearSetup && set && current ? changesOf(set.gear, current) : [],
			cells: cells.map(
				(cell, index) =>
					cell && {
						gain: gainLabel(cell.gainPct),
						dps: formatBulkDps(cell.result.dpsMetrics.avg),
						tint: cell.tint,
						best: cell.best,
						tooltip: cellTooltip(cell, columns[index]),
					},
			),
		})),
		lowTint: Math.min(0, ...tints) as GainTint,
		highTint: Math.max(0, ...tints) as GainTint,
		builds: rows.some(row => row.settings !== null),
		againstBest: entries[0]?.results.referenceIsCurrent === false,
	};
};

// The dialog's popup mounts this on open, so the comparison is built only while the dialog shows.
const BulkCompareTable = ({ entries }: { entries: readonly BulkEncounterResults[] }) => {
	const tooltipId = useId();
	const { columns, rows, lowTint, highTint, builds, againstBest } = useMemo(() => tableOf(entries), [entries]);
	return (
		<div className="flex min-w-0 flex-col gap-4" data-testid="bulk-compare-table">
			<p className="mb-0 text-sm">{t(againstBest ? 'table_caption_best' : 'table_caption')}</p>
			<div className="max-h-[60vh] overflow-auto">
				<table className="w-full border-separate border-spacing-1">
					<thead>
						<tr>
							<th scope="col" className="sticky top-0 left-0 z-20 bg-background text-left">
								{t(builds ? 'table_build' : 'table_set')}
							</th>
							{columns.map((column, index) => (
								<th key={index} scope="col" className="sticky top-0 z-10 bg-background align-bottom">
									{column.label}
									<span className="block text-sm font-normal text-muted">{column.length}</span>
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{rows.map(row => (
							<tr key={row.key} data-testid="bulk-compare-row">
								<th scope="row" className="sticky left-0 z-10 bg-background text-left align-middle font-normal">
									{row.label}
									<div className="text-sm">{row.bundle ?? <BulkSetupLines labels={row.parts} />}</div>
									{row.changes.map((item, index) => (
										<span key={index} className="block truncate text-sm text-muted" title={item}>
											{item}
										</span>
									))}
								</th>
								{row.cells.map((cell, index) =>
									cell ? (
										<td
											key={index}
											tabIndex={0}
											className={clsx(
												'py-4 text-center tabular-nums',
												TINT_CLASSES[cell.tint],
												cell.best && 'outline-2 -outline-offset-2 outline-white',
											)}
											data-best={cell.best ? '' : undefined}
											data-testid="bulk-compare-cell"
											{...tooltipAnchorProps(tooltipId, cell.tooltip)}>
											<span className="block text-lg font-bold">{cell.gain}</span>
											<span className="block text-sm">{cell.dps}</span>
										</td>
									) : (
										<td key={index} className="border border-dashed border-border py-4 text-center text-muted" data-gap="">
											<span aria-hidden>—</span>
											<span className="sr-only">{t('not_ranked')}</span>
										</td>
									),
								)}
							</tr>
						))}
					</tbody>
				</table>
			</div>
			{/* Each encounter tints on its own scale, so the ends name what a tint means. */}
			<div className="flex flex-wrap items-center gap-2 text-sm text-muted">
				{t(lowTint < 0 ? 'table_legend_loss' : 'table_legend_none')}
				<span aria-hidden className="flex">
					{TINTS.filter(tint => tint >= lowTint && tint <= highTint).map(tint => (
						<span key={tint} className={clsx('h-4 w-6', TINT_CLASSES[tint])} />
					))}
				</span>
				{t(highTint > 0 ? 'table_legend_gain' : 'table_legend_none')}
				<span aria-hidden className="ml-2 h-4 w-6 outline-2 -outline-offset-2 outline-white" />
				{t('table_legend_best')}
				<span aria-hidden className="ml-2 h-4 w-6 border border-dashed border-border" />
				{t('table_legend_gap')}
			</div>
			<Tooltip id={tooltipId} place="left" />
		</div>
	);
};

export interface BulkCompareDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

export const BulkCompareDialog = ({ open, onOpenChange }: BulkCompareDialogProps) => {
	const entries = useBulkResults();
	return (
		<Dialog open={open} onOpenChange={onOpenChange} size="xl" title={t('title')} testId="bulk-compare-dialog">
			{entries && <BulkCompareTable entries={entries} />}
		</Dialog>
	);
};
